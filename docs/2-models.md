# Stage 2: the models, in plain language

This stage uses the clean table from stage 1 to do three things:

| Question | Method | Kind of learning |
|---|---|---|
| What is this player worth? | Gradient boosting | Supervised: it learns from known answers |
| Is the recorded value low, fair or high? | A fair range measured on past errors | A rule, not a model |
| Who plays in a similar way? | K-means | Unsupervised: there are no answers to learn from |

## Part 1: predicting the value

### Preparing the inputs

The 16 inputs cannot go into a model as they are. `features.py` changes them first.

- **Playing stats** become "how unusual is this for the position and season?". 0 is average and 1 is clearly above. This matters because 0.2 goals per 90 minutes is a lot for a centre-back but little for a striker.
- **Values** become logarithms, so being wrong by half counts the same for a €2m player and a €60m player.
- **The league** becomes one number: how far last year's values in that league are above or below the average player. In 2025/26 the Premier League has 0.96 and Ligue 1 has -0.50.
- **Two helpers** are added: age squared, and age combined with last year's value. A young player's value usually grows faster.
- **Older prices** are lifted to the level of the latest training season, because values rise over the years.

### The two models we compared

- **Ridge regression** gives each input a weight and adds everything up. It is simple and easy to explain.
- **Gradient boosting** builds 400 small decision trees, one after another. Each new tree corrects part of the mistakes that are left. It can find patterns such as "this matters only for young players".

We fixed a rule before looking at any results: **use ridge unless boosting cuts the error by at least 5%.** Boosting cut it by 11.6%, so boosting was chosen.

Each season was predicted by a model that had seen only earlier seasons. These are the averages for 2021/22 to 2024/25:

| Method | Log error | Average error |
|---|---|---|
| Typical value for position and age | 0.873 | €11.1m |
| Repeat last year's value | 0.467 | €5.2m |
| Ridge regression | 0.274 | €3.8m |
| **Gradient boosting** | **0.242** | **€3.2m** |

The first two rows are **baselines**: simple rules that a useful model must beat.

### The final test

The final model learned from 10,361 rows, from 2017/18 to 2024/25 without the Covid season. We then tested it **once** on 2025/26, and changed nothing in the model afterwards.

| Method | Average error | Typical error |
|---|---|---|
| Typical value for position and age | €12.5m | 63% |
| Repeat last year's value | €6.5m | 33% |
| **Our model** | **€4.1m** | **19%** |

"Typical error" is the middle one: half of the players have a smaller error and half a larger one. 61% of the predictions were within 25% of the recorded value.

## Part 2: undervalued, fair or overvalued

A prediction is never exact, so a small gap means nothing. We need to know how big a gap is normal.

We looked at the predictions for the four past seasons and divided each recorded value by its prediction. The **fair range** holds the middle 68% of those results. Cheap and expensive players have different ranges:

| Predicted value | Fair range |
|---|---|
| Under €3m | 0.75 to 1.37 times the prediction |
| €3m to €8m | 0.69 to 1.35 |
| €8m to €20m | 0.74 to 1.36 |
| €20m and over | 0.77 to 1.21 |

Below the range is **undervalued**, inside is **fairly valued**, and above is **overvalued**.

### Example: Florian Wirtz, 2025/26

| Step | Value |
|---|---|
| Last year's value (an input) | €140m |
| The model's prediction | €91.1m |
| Fair range | €69.9m to €109.9m |
| Recorded value on 3 June 2026 | €100m |
| Label | **Fairly valued** |

His value fell by €40m, but after this season's stats the model expected a fall too.

### What the label does not mean

"Undervalued" is not a buying tip. It means the recorded value is lower than last year's value and this season's stats suggest. The model cannot see injuries, contract length, reputation or potential.

## Part 3: similar players

K-means puts players into groups:

1. Place a few centres at random.
2. Give every player to the nearest centre.
3. Move each centre to the middle of its players.
4. Repeat until nothing changes.

We use only the eight playing stats, and each position has its own K-means. Age, value and league are not used, so "similar" means **similar playing style**, not the same quality or price.

The site then shows the five closest players from the same group. For Bukayo Saka these are Ludovic Blas, Derry Scherhant, Phil Foden, Harry Wilson and Jonathan Rowe.

### How many groups?

We tried 2 to 6 groups for each position. The **silhouette** score measures how well separated groups are: near 1 is clearly separate, near 0 is overlapping. Two groups scored best in every position, and ten different random starting seeds all made the same choice.

**But the scores are low, from 0.17 to 0.24.** For comparison, we split one random cloud of points in two. Only the winger groups scored clearly better than that. So K-means has not discovered two natural types of player. It cuts one continuous range into a more attacking half and a less attacking half.

## How to run it

In PowerShell, in the project folder, after building the table from stage 1.

This trains the final model, repeats its test and makes the groups:

```powershell
.venv\Scripts\python.exe -m backend.train
```

This repeats the comparison between ridge and boosting:

```powershell
.venv\Scripts\python.exe -m backend.ml.compare_models
```

## How it was checked

- 283 automatic tests pass for stages 1 and 2 together.
- We changed the answers of the tested season on purpose. The predictions did not change, so the model does not use them.
- We rehearsed the final test on 2024/25 first. This caught a small mistake in the fair ranges before the real test.
- Separate code gave the same test errors and labels. For the groups, it also chose two everywhere and put at least 98.5% of players in the same one.

## Limits to be honest about

- **Expensive players are harder.** For players worth €50m or more, the average error in the final test was €16.5m.
- **Labels lean by price.** Under €3m, 60 players were undervalued and 5 overvalued. From €50m up, 9 were undervalued and 49 overvalued.
- **Sudden rises are missed.** Jérémy Jacquet went from €10m to €55m. The model said €16m.
- **Extreme players can get odd results.** Lamine Yamal was recorded at €200m, the joint highest value in the table. The model said €277m, so he is labelled undervalued.
- **Very young players are rare.** Only 33 training rows are for players under 19, so those predictions are less certain.
- **Players new to the data are harder** than players the model saw in earlier seasons.

## Questions you may be asked

**Why is this supervised learning?**
Each training row has the right answer, the recorded market value. The model learns to get close to it.

**Why not just use last year's value?**
We tested that. It had an average error of €6.5m on 2025/26, against €4.1m for the model.

**How important is last year's value?**
It is by far the strongest input. Without it, the average error over the four past seasons rises from €3.2m to €5.8m.

**Why did you choose boosting if ridge is easier to explain?**
We decided in advance that boosting had to be at least 5% better. It was 11.6% better, and ahead in all four seasons.

**Is the model overfitted?**
Overfitting means doing well on known data but badly on new data. On the unseen season 2025/26 the typical error was 19%, the same as in the comparison.

**Then why did the average error rise from €3.2m to €4.1m?**
We chose the settings on those four past seasons, so €3.2m was slightly optimistic. The model also did worse on the most expensive players in 2025/26, and a few big misses raise an average.

**Why does the test count only once?**
If we changed the model after seeing the result and tested again, we would be fitting the model to the test. It would no longer be a fair test.

**Why does the fair range use 68%?**
It is a common choice for "normal": about two thirds of players. A wider range would give fewer labels, and a narrower one would give more. The choice was made before the test.

**Why only two groups?**
Two had the best score. More groups fitted worse, because playing styles blend into each other.

**If the groups are weak, why use K-means at all?**
It gives a first, simple split by style. The useful part is the list of closest players inside the group.
