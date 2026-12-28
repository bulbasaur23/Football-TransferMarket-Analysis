# Stage 1: the data, in plain language

This stage turns the raw files into one clean table. Everything later (prediction, similar players, labels and charts) uses only this table.

**One row is one player in one season.** It holds the 17 inputs the site will ask for, and the market value the model must learn to predict.

## The two sources

| Source | What we take from it |
|---|---|
| FBref stats files (CSV) | Matches, starts, minutes, team points and the eight playing stats |
| Transfermarkt data (DuckDB file) | Market values with their dates, birth dates and positions |

We need both. FBref has no market values. The Transfermarkt file has only two of our eight playing stats, goals and assists.

The market values are estimates published by Transfermarkt. They are not transfer fees.

The table covers the top divisions of England, Spain, Italy, Germany and France, from 2017/18 to 2025/26. Goalkeepers are left out, because stats like shots and crosses do not describe their job.

## The steps

| Step | What happens | File |
|---|---|---|
| 1. Load | Read the two stats files, fix known problems, remove goalkeepers | `load_stats.py` |
| 2. Match | Find each player's Transfermarkt ID | `match_players.py` |
| 3. Combine | Add up the clubs a player had in one season | `build_table.py` |
| 4. Add | Attach position, age, last year's value, the mid-season value and the value to predict | `build_table.py` |
| 5. Check | Leave out incomplete rows, list them, and save the table | `build_table.py` |

`load_transfermarkt.py` is the only file that opens the DuckDB file, and it opens it read-only.

## Example: Aubameyang, 2021/22

He played for Arsenal, then moved to Barcelona during the season.

| Club | Matches | Minutes | Goals | Team points per match |
|---|---|---|---|---|
| Arsenal | 14 | 1,037 | 4 | 1.64 |
| Barcelona | 17 | 1,082 | 11 | 2.24 |
| **Our row** | **31** | **2,119** | **0.64 per 90** | **1.95** |

- **Goals per 90 minutes:** 15 goals × 90 ÷ 2,119 minutes = 0.64.
- **Team points:** an average weighted by minutes, so the club he played for more counts slightly more.
- **League:** La Liga, because he played more minutes there.
- **Last year's value:** €25m, dated 8 June 2021. This is an input.
- **Mid-season value:** €15m, dated 23 December 2021. This is an input too.
- **Value to predict:** €15m, dated 3 June 2022. This is the answer the model must learn.

## The most important rule: dates

A model must never see information from the future. If it did, it would look very accurate in testing and then fail on real players. This mistake is called **data leakage**.

```
last year's value  →  mid-season value        →  last match  →  value to predict
(up to 31 August)     (September to February)    (May/June)     (after it, up to 31 August)
```

- **Value to predict:** the first value dated after the last match of the player's league. If they played in two leagues, we wait for the later one to end.
- **Last year's value:** the last value dated up to 31 August at the start of the season, and less than 12 months older than that.
- **Mid-season value:** the last value dated from 1 September to the end of February. Most are from December. It is always at least 100 days older than the value being predicted.

Some columns are never read, because they would give the answer away or describe today instead of that season: the player's current value, their highest value ever, and their current contract end date.

One honest detail: some leagues start before 31 August. In 63 of the 11,861 rows, the player had already played one or two matches when last year's value was set. It still comes about nine months or more before the value being predicted.

## How players are matched

The two sources share no player ID, and names are spelled differently. So we match **the club first, then the player inside that club's squad**.

1. **Club:** the Transfermarkt club that shares the most players that season.
2. **Exact:** same name and birth year, ignoring accents and capitals.
3. **Nickname:** a list of 24 players checked by hand. FBref's Javier Hernández is "Chicharito" on Transfermarkt.
4. **Careful:** minutes within 60 of each other, plus the same full name, or a shared name word and a birth year at most one apart.
5. **Otherwise:** no match. Nobody is guessed.

**Why the club comes first:** in 2025/26 there were two players called Vitinha, both born in 2000. One played 2,119 minutes for Paris Saint-Germain and the other 2,226 for Genoa. Name, birth year and minutes cannot separate them reliably, but the club can.

Every row with 900 or more minutes found a match: 12,619 exact, 682 careful and 52 by nickname. A reviewer checked 50 of the less certain ones by hand and found no mistakes.

## Our choices, and why

| Choice | Reason |
|---|---|
| Per 90 minutes | A substitute and a regular can be compared fairly |
| At least 900 minutes (ten full matches) | With few minutes, one lucky goal makes a player look like a star |
| No 2019/20 | Covid moved the end of the season. Only 38% of players got a new value in the normal period |
| Position from that season's line-ups | Today's position may have changed since then |
| Five leagues only | For other leagues we have just goals and assists. In a rough test, adding nine leagues did not clearly improve predictions |

## Problems we found in the raw files

- **One player appeared 512 times** in a single season. We keep one row.
- **Shots were counted in two ways.** The older file leaves out penalties and the 2025/26 file includes them. We add them back to the older file. It does not say which penalties were saved, so those are still missing from its shots on target.
- **Some birth years are wrong** in the stats files, so age uses Transfermarkt's birth date.
- **Transfermarkt's match records miss some players** for a whole season, such as Benzema in 2020/21. The line-ups fill that gap.

## The result

| Season | 17/18 | 18/19 | 20/21 | 21/22 | 22/23 | 23/24 | 24/25 | 25/26 |
|---|---|---|---|---|---|---|---|---|
| Players | 1,500 | 1,470 | 1,511 | 1,506 | 1,506 | 1,492 | 1,393 | 1,483 |

- **11,861 rows** from 4,169 different players.
- **10,354 rows** have a value and can train the model (2017/18 to 2024/25).
- **1,479 rows** from 2025/26 have a value and are kept for testing, never for training.
- **28 rows** have no value after the season, so they are not used for training or testing.
- **127 more** player-seasons were left out because something was missing or impossible. In 76 of them there was no value from the year before, and in 46 no mid-season value. Of the 127, 65 are from 2024/25, because the source file has no values for those players around that season. That is one reason why 2024/25 has fewer players.

`artifacts/left_out.csv` lists everyone who was left out, with the reason. It also lists the 61 stats rows without a match.

## How to run it

In PowerShell, in the project folder. This builds the table in a few seconds and prints a report:

```powershell
.venv\Scripts\python.exe -m backend.build_data
```

This runs all the tests:

```powershell
.venv\Scripts\python.exe -m pytest
```

## How it was checked

- 123 automatic tests check loading and building the table, and others check the matching. Most use tiny made-up examples, and some check the real files.
- We broke the code on purpose, one rule at a time, to see whether the tests notice. This showed gaps in the tests, which we closed.
- The final table was rebuilt twice with separate code. Apart from rounding differences of 0.01, the results were the same.
- Running the command twice gives identical files.
- The command stops with an error if a season is unfinished, a number is outside the slider limits, or too few players are matched.

## Limits to be honest about

- The stats cover league matches only. Cups and European matches are not included.
- Transfermarkt values are estimates, so the model learns to copy those estimates, not the true price.
- Players with under 900 minutes cannot be judged by this project.
- The download pages name free licences, but the numbers were first collected from FBref and Transfermarkt, which have their own terms. So the raw files are not uploaded.

## Questions you may be asked

**What is data leakage, and how did you avoid it?**
It means using information that would not have been known at the time. We compare dates: last year's value comes from the start of the season, and the value to predict comes after the last league match.

**Is using earlier values cheating?**
No. Last year's value and the mid-season value are both known before the value we predict. But they are strong hints, so the model must beat simple rules that just repeat them.

**Why not match players by name only?**
Two different players can share a name and even a birth year, like the two Vitinhas. Matching the club first keeps them apart.

**Why are there only 11,861 rows?**
They cover about 90% of all outfield minutes in those five leagues and eight seasons. In a rough test, using all the training rows instead of three quarters improved the results only slightly.

**Why keep 2025/26 separate?**
To test the model on a season it did not learn from, which is how it would be used in real life. We used it twice: before and after the mid-season value became an input. So it is no longer a completely fresh test, and we say so.

**What happens to a player with missing data?**
They are left out and listed with the reason. We never fill in a guess.

**Why not split the data randomly for testing?**
The same player appears in several seasons, and last year's value is often exactly the answer of their previous row. A random split would leak answers, so we split by season.
