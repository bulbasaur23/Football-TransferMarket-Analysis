# Stage 0: setup, in plain language

This stage prepares the tools. It contains no project code yet.

## What was set up

| Item | What it is | Why |
|---|---|---|
| Git repository | A history of the project's files | Each approved step is saved and can be undone |
| `.venv` folder | A private set of packages that uses the Python 3.11 installed on this computer | Other projects on the computer cannot break this one |
| `requirements.txt` | The 8 packages we chose | Short and easy to read |
| `requirements-lock.txt` | All 34 packages, including the ones our 8 depend on | Anyone who installs it gets the exact versions we tested |
| DuckDB file | The Transfermarkt data | Smaller and faster than the CSV files |

## The packages we chose

- **pandas and numpy:** tables and calculations
- **duckdb:** reads the Transfermarkt data file
- **scikit-learn:** the prediction model and K-means
- **fastapi and uvicorn:** the backend that answers the website
- **pytest and httpx2:** automatic tests

## Why DuckDB is a file and not a server

Databases such as MySQL usually run as a separate program that must be started and logged in to. DuckDB does not. It is a real database engine, but it runs inside our Python program and keeps all its data in one file. We use it through a Python package.

- The project opens the file **read-only**, so our code cannot change the raw data.
- Only the data step will read it. The website will never touch it.
- It holds the same data as the Transfermarkt CSVs. We compared all 12 tables. The only difference is that blanks in two text columns are stored as empty text.
- It takes 201 MB instead of about 870 MB. Loading the columns we need took 0.6 seconds instead of 2.8 in one test on this computer.

It does not have every stat. Shots, crosses, fouls won, interceptions and tackles come from separate stats files (CSV).

## What stays out of git

The raw data, the trained models and `.venv` are not uploaded. The data is too large, and it was first collected from websites that have their own terms. `.gitignore` lists everything that is left out.

## How to install

Python 3.11 must already be installed. Then run these in PowerShell, in the project folder:

```powershell
py -3.11 -m venv .venv
```

```powershell
.venv\Scripts\python.exe -m pip install -r requirements-lock.txt
```

The DuckDB file goes here: `data/04_transfermarkt/transfermarkt-datasets.duckdb`

## What was checked

- The DuckDB file in the project is an exact copy of the original (same checksum, a fingerprint of the file's contents).
- The file opens read-only and shows 13 tables: the 12 data tables and a one-row version table. An attempt to write to it was refused.
- A new, empty environment installed correctly from the lock file and ended up with exactly those versions.
- Git does not list the raw data.

## Questions you may be asked

**Why use a virtual environment?**
It keeps this project's package versions separate, so an update for another project cannot break it.

**Why fix exact versions?**
A newer version can change behaviour or results. With fixed versions, the project can be set up the same way later.

**Why have two requirements files?**
One shows what we chose. The other records everything that was installed, so the setup can be repeated.

**Why not use only pandas and CSVs?**
That would work. DuckDB is a convenience: one smaller file, faster loading, and columns that already have types such as dates and numbers.

**So is DuckDB a database or not?**
Yes. It is a database engine without a server: there is nothing to start, log in to or keep running.

**Is DuckDB used for the model?**
No. It only supplies the data. The model is trained with scikit-learn.
