"""Group players by playing style with K-means, and find the players closest to someone's style."""

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import adjusted_rand_score, silhouette_score

from backend.ml.features import POSITIONS, STATS, make_features

GROUP_COUNTS = range(2, 7)
SMALLEST_GROUP = 30
# K-means starts from random centres, so it keeps the best of 20 starts.
STARTS = 20
# The first seed makes the groups. The others only check that the choice does not depend on luck.
SEEDS = range(10)
# Near the edge: the second centre is at most 10% farther away than the nearest one.
EDGE = 1.1

STAT_WORDS = {
    "goals_per_90": "goals", "assists_per_90": "assists", "shots_per_90": "shots",
    "shots_on_target_per_90": "shots on target", "crosses_per_90": "crosses", "fouls_won_per_90": "fouls won",
    "interceptions_per_90": "interceptions", "tackles_won_per_90": "tackles won",
}


def scale_style(rows, seasons):
    """The eight playing stats, compared with the same position and season as in the value model."""
    return make_features(rows, seasons)[STATS]


def fit_groups(pool, seasons):
    """Return one K-means for each position, and a report on how the number of groups was chosen."""
    groups, report = {}, {}
    for position in POSITIONS:
        style = scale_style(pool[pool["position"] == position], seasons)
        tries = [try_group_counts(style, seed) for seed in SEEDS]
        choices = [choose_group_count(tried) for tried in tries]
        count = choices[0]
        kmeans = [make_kmeans(count, seed).fit(style) for seed in SEEDS]
        groups[position] = kmeans[0]
        report[position] = {
            "group_count": count,
            "tried": tries[0],
            "seeds_with_same_choice": choices.count(count),
            # 1 means that every seed makes exactly the same groups.
            "lowest_agreement": float(min(adjusted_rand_score(kmeans[0].labels_, other.labels_) for other in kmeans)),
            "groups": [
                {"group": number, "size": int((kmeans[0].labels_ == number).sum()),
                 "description": describe(pd.Series(centre, index=STATS), position)}
                for number, centre in enumerate(kmeans[0].cluster_centers_)
            ],
        }
    return groups, report


def make_kmeans(count, seed):
    return KMeans(n_clusters=count, n_init=STARTS, random_state=seed)


def try_group_counts(style, seed=0):
    """Measure every number of groups. A silhouette near 1 means clearly separate groups, near 0 overlapping ones."""
    tried = []
    for count in GROUP_COUNTS:
        labels = make_kmeans(count, seed).fit_predict(style)
        tried.append({
            "groups": count,
            "silhouette": float(silhouette_score(style, labels)),
            "smallest_group": int(np.bincount(labels).min()),
        })
    return tried


def choose_group_count(tried):
    """Take the best silhouette among the choices without a very small group."""
    allowed = [row for row in tried if row["smallest_group"] >= SMALLEST_GROUP]
    if not allowed:
        raise ValueError(f"Every number of groups leaves one with fewer than {SMALLEST_GROUP} players")
    return max(allowed, key=lambda row: row["silhouette"])["groups"]


def assign_groups(rows, seasons, groups):
    """Return each player's group, and whether they sit between two groups."""
    style = scale_style(rows, seasons)
    result = pd.DataFrame({"group": 0, "near_edge": False}, index=rows.index)
    for position, kmeans in groups.items():
        here = rows["position"] == position
        if here.any():
            distances = kmeans.transform(style[here])
            nearest, second = np.sort(distances, axis=1)[:, :2].T
            result.loc[here, "group"] = distances.argmin(axis=1)
            result.loc[here, "near_edge"] = second <= EDGE * nearest
    return result


def closest_players(player, pool, leave_out=None, count=5):
    """Return the players of the same position and group with the most similar style, closest first.

    player and pool hold the scaled style, the position and the group. The pool must
    contain only players with a recorded value, because the website shows it.
    """
    same = pool[(pool["position"] == player["position"]) & (pool["group"] == player["group"])]
    same = same[same["player_id"] != leave_out]
    distance = np.sqrt(((same[STATS] - player[STATS].astype(float)) ** 2).sum(axis=1))
    return same.assign(distance=distance).sort_values(["distance", "player_id"]).head(count)


def describe(centre, position):
    """Name the two stats in which a group differs most from the average player of the position."""
    first, second = centre.abs().sort_values(ascending=False, kind="stable").index[:2]
    words = {stat: "more" if centre[stat] > 0 else "fewer" for stat in (first, second)}
    # No second "more" or "fewer" when both go the same way.
    link = "and" if words[first] == words[second] else f"and {words[second]}"
    text = f"{words[first]} {STAT_WORDS[first]} {link} {STAT_WORDS[second]}"
    return f"{text.capitalize()} than the average {position.replace('_', '-')}"
