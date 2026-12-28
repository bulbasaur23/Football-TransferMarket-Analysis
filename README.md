# FootStatsEval

FootStatsEval predicts the market value of a football player from 17 numbers, such as age, minutes and goals. You can pick one of 1,483 real players or set your own stats.

**Try it online: [footstatseval.onrender.com](https://footstatseval.onrender.com).** The free host puts the website to sleep after 15 minutes without visitors, so the first visit can take about a minute.

![The Value page: Bukayo Saka, predicted value €134.3m, with the label Undervalued and a wide chart of his value over the year](docs/images/value.png)

## What it does

| Page | What you see |
|---|---|
| **Stats** | 15 sliders and two lists in four groups. Every number can also be typed |
| **Value** | The predicted value. A real player with their real stats also gets a label: undervalued, fairly valued or overvalued |
| **Similar** | The five players with the most similar playing style, with a chart that puts two players head to head |
| **Why** | What moved the prediction up or down |

A label is **not a buying tip**. It says that the recorded value is lower or higher than the model expects.

![The Similar page: Saka and Ludovic Blas head to head, with their ranks in eight stats](docs/images/similar.png)

![The Why page: earlier market values add the most to Saka's prediction](docs/images/why.png)

## How good the predictions are

The model learned from the seasons 2017/18 to 2024/25, without 2019/20. It was then tested on 1,479 players of 2025/26.

| Method | Average error | Typical error |
|---|---|---|
| Repeat last year's value | €6.5m | 33% |
| Repeat the mid-season value | €3.7m | 18% |
| **This model** | **€2.9m** | **13%** |

"Typical" means that half of the players have a smaller error and half a larger one.

**2025/26 was used for testing twice.** The first test was before the mid-season value became an input. That input was chosen using earlier seasons only, but the season is no longer a completely fresh test.

## Set it up

These steps were tested on Windows 11, in PowerShell. Run every command in the project folder. The installed project with its data needs about 700 MB.

### 1. Install the tools

- [Python 3.11](https://www.python.org/downloads/)
- [Node.js 24](https://nodejs.org/)
- [Git](https://git-scm.com/)

### 2. Get the code

```powershell
git clone https://github.com/bulbasaur23/Football-TransferMarket-Analysis.git
```

```powershell
cd Football-TransferMarket-Analysis
```

### 3. Get the three data files

The data is not part of this repository. First make the folders:

```powershell
mkdir data/01_stats_2017_to_2025, data/02_stats_2025_26, data/04_transfermarkt
```

Then download these files. Kaggle asks you to sign in, and gives you a ZIP file that you have to unpack.

| File | From | Put it in | Size in bytes |
|---|---|---|---|
| `Top5_League_Players_2017to2024_dataset.csv` | [Kaggle: player stats 2017 to 2025](https://www.kaggle.com/datasets/emrey3lmaz/top-5-league-football-player-stats-2017-2025) | `data/01_stats_2017_to_2025` | 13,054,552 |
| `players_data-2025_2026.csv` | [Kaggle: player stats 2025/26](https://www.kaggle.com/datasets/hubertsidorowicz/football-players-stats-2025-2026) | `data/02_stats_2025_26` | 1,030,833 |
| `transfermarkt-datasets.duckdb` | [transfermarkt-datasets](https://github.com/dcaribou/transfermarkt-datasets), with the command below | `data/04_transfermarkt` | 210,776,064 |

```powershell
curl.exe -L -o data/04_transfermarkt/transfermarkt-datasets.duckdb https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/data/transfermarkt-datasets.duckdb
```

If a size is different, the file was updated after December 2026. The project may still work, but your numbers will not be exactly the same as here.

### 4. Install the packages

```powershell
py -3.11 -m venv .venv
```

```powershell
.venv\Scripts\python.exe -m pip install -r requirements-lock.txt
```

```powershell
npm.cmd --prefix frontend ci
```

### 5. Build the table and train the models

You need to do this only once. The first command cleans the data and matches the players. The second one trains the models, tests them and saves everything in the folder `artifacts`. Together they take less than a minute.

```powershell
.venv\Scripts\python.exe -m backend.build_data
```

```powershell
.venv\Scripts\python.exe -m backend.train
```

### 6. Start it

The backend and the website each need their own terminal. Start the backend first:

```powershell
.venv\Scripts\python.exe -m uvicorn backend.api.main:app
```

Then start the website in a second terminal:

```powershell
npm.cmd --prefix frontend run dev
```

Open http://localhost:5173. To stop either one, press Ctrl + C in its terminal.

## Run the tests

```powershell
.venv\Scripts\python.exe -m pytest
```

```powershell
npm.cmd --prefix frontend test
```

There are 526 tests for the data, the models and the backend, which take about two minutes, and 319 for the website. Without the data files, some of the first group are skipped.

## Put it online

The pages and the backend can run together from one address, for example on [Render](https://render.com/), which runs the online version. First build the pages, and then make the package:

```powershell
npm.cmd --prefix frontend run build
```

```powershell
.venv\Scripts\python.exe -m backend.make_package
```

This creates the folder `package` with everything the host needs, and the settings for Render in `render.yaml`. **Put this folder only in a private repository,** because it holds player data and the trained models.

## How it works

1. **Data:** league stats and Transfermarkt values are cleaned and joined into one table, with one row per player and season.
2. **Models:** gradient boosting predicts the value. K-means groups players by playing style.
3. **Backend:** a FastAPI server checks the inputs, makes the prediction and decides whether a label is allowed.
4. **Website:** a React page asks the backend and shows the result.

| Folder | What is in it |
|---|---|
| `backend/data` | Cleaning and matching the data |
| `backend/ml` | The models, the labels and the similar players |
| `backend/api` | The server |
| `frontend/src` | The website |
| `design` | The design sample and its rules |
| `docs` | Explanations in plain language |

Each part has its own explanation: [setup](docs/0-setup.md), [data](docs/1-data.md), [models](docs/2-models.md), [backend](docs/3-backend.md), [design](docs/4-design.md) and [website](docs/5-frontend.md).

## Data sources and licences

| Data | Collected from | Licence named on the download page |
|---|---|---|
| Player stats 2017/18 to 2024/25 | FBref | CC0 |
| Player stats 2025/26 | FBref | MIT |
| Market values, positions, clubs and line-ups | Transfermarkt | CC0 |

The people who published these files chose the licences. FBref and Transfermarkt have their own terms, so read those before you use the data for anything else. Market values are Transfermarkt's estimates, not transfer fees.

The font is Libre Franklin, under the [SIL Open Font License](frontend/public/libre-franklin-license.txt).

## What it cannot do

- **It knows only five leagues:** Premier League, La Liga, Serie A, Bundesliga and Ligue 1. There are no goalkeepers, and real players need at least 900 minutes.
- **It does not update by itself.** The values are from June 2026 at the latest.
- **It leans on earlier market values.** It cannot see injuries, contracts, reputation or potential.
- **Expensive players are harder.** From €50m up, the average error in the test was €11.1m.
- **Labels lean by price.** Expensive players are called overvalued more often, and cheap ones undervalued.
- **The groups overlap.** K-means splits a continuous range of styles and has not found separate types of player.
- **It has not been tested** on a real phone, with a screen reader, or in Firefox or Safari.
