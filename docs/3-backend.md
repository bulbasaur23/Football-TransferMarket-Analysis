# Stage 3: the backend, in plain language

The **backend** is the part of the website that visitors do not see. The page they see is the **frontend**.

Think of a restaurant. The frontend is the waiter, who takes your order. The backend is the kitchen, which makes the food. The visitor never enters the kitchen.

## What the backend can be asked

The frontend sends a request to an address, and the backend sends an answer back.

| Address | What it answers |
|---|---|
| `/api/health` | "Yes, I am running" |
| `/api/options` | What the form needs: names, help texts and limits of the 17 inputs |
| `/api/players` | The list of 1,483 players from 2025/26, for the name search |
| `/api/players/{id}` | One player's 17 inputs |
| `/api/predict` | The prediction, the label, similar players and the chart numbers |

The trained models are loaded once, when the server starts. No training happens while someone uses the site, so an answer usually takes about a tenth of a second.

## One request from start to finish: Bukayo Saka

**1. Choose the player.** The backend sends his 17 inputs, such as his age (24) and his mid-season value (€130m). It does **not** send his recorded value yet, because that is what the visitor wants to compare with.

**2. Press predict.** The 17 inputs go to the backend.

**3. Check the inputs.** All 17 must be there, inside their limits, and possible together. If someone sends an age of 99 and more goals than shots on target, both mistakes come back at once:

- "Age must be between 16 and 43."
- "Goals cannot be more than shots on target (1.09)."

**4. Predict.** The model from stage 2 says **€134.3m**. The fair range for that prediction is €113.4m to €153.6m.

**5. Compare.** His recorded value on 3 June 2026 was €110m. That is below the fair range, so the label is **undervalued**.

**6. Find similar players.** The five closest in style are Ludovic Blas, Derry Scherhant, Phil Foden, Harry Wilson and Jonathan Rowe.

**7. Work out the chart numbers.** These are explained below.

**8. Add warnings if needed.** For example, the model has learned from few players with an earlier value above €150m. For them, the backend says that the prediction is less certain. Saka gets no warning.

## The five cases

A label is only fair when we compare a real player's recorded value with that same player's real stats. So the backend first decides which case it is:

| Case | Example | Label? |
|---|---|---|
| Real player, real stats | Saka, nothing changed | **Yes** |
| Real player, changed stats | Saka with 0.29 goals per 90 instead of 0.28 | No, marked as **hypothetical** |
| No name | The visitor only moves the sliders | No |
| Unknown name | A name that was typed but not chosen from the list | No |
| No recorded value | Salomón Rondón, one of four such players | No |

The prediction, similar players and charts are shown in all five cases.

### Why do changed stats lose the label?

Saka's €110m belongs to the season he really played. If you give him more goals, you have invented a different player, and nobody ever recorded a value for that player. Comparing the two would be wrong.

So in this case the backend leaves out his recorded value, its date and the gap. They are not hidden on the page: they are **never sent**. Even someone who looks at the raw answer cannot find them there.

## The chart numbers, worked out by hand

### Style profile: how does he rank?

Saka scores 0.28 goals per 90 minutes. There are 417 wingers in the 2025/26 list, and he is one of them.

- 320 score less.
- 5 have exactly 0.28, including Saka. Ties count half, so that is 2.5.
- (320 + 2.5) ÷ 417 = 0.773, so his rank is **77 out of 100**.

**Why do ties count half?** 149 of the 340 centre-backs have no goals. They share the places from 0 to 44 out of 100. Counting half puts each of them in the middle of those places, at 22.

A high rank means "more", not "better".

The answer also has the eight stats and ranks of each similar player, worked out in the same way, so the page can show two players side by side.

### What shaped this prediction: how much does his age matter?

We change one thing, predict again, and look at the difference.

| | Prediction |
|---|---|
| Saka as he is, aged 24 | €134.3m |
| The same player with a typical winger's age, 26 | €128.8m |
| **Effect of his age** | **+€5.5m** |

We do this for seven parts. For Saka, the biggest is his earlier values: +€111.1m.

- **"Typical"** is the middle value for the position in the seasons the model learned from, 2017/18 to 2024/25.
- **The league** has no middle, so we predict with all five leagues and take the middle prediction.
- **Some inputs move together**, such as goals and shots, because changing only one could create an impossible player.

**The bars do not add up to the prediction.** Each one changes a single part and leaves the rest as it is. They also explain the model, not the real reason for a player's price.

## How to try it

In PowerShell, in the project folder, after running the stage 1 and stage 2 commands:

```powershell
.venv\Scripts\python.exe -m uvicorn backend.api.main:app
```

Then open http://127.0.0.1:8000/docs, choose an address and click **Try it out**. Press **Ctrl+C** in PowerShell to stop the server.

## How it was checked

- More than 500 automatic tests pass for the data, the models and the backend.
- We broke the backend code on purpose in more than 100 ways. The tests, some of them added along the way, now catch every one.
- All 1,483 real players went through the backend. Their labels are the same as in the final test of stage 2.
- Separate reviewers tried more than 1,300 times to get a recorded value or real stats out of an answer that should not contain them. No attempt worked.

## Limits to be honest about

- **Very low values are a weak spot.** Below about €300,000, a lower mid-season value can give a higher prediction. The backend shows a warning but does not correct it.
- **Without a chosen player, a real player can appear.** If you enter Saka's exact stats, or stats very close to them, without choosing him, he is usually listed as a similar player, together with his recorded value. That is correct, because he is a real player with such stats. When he **is** chosen, he is always left out of that list.
- **The player list is fixed.** It covers 2025/26 only. Newer data means running the stage 1 and stage 2 commands again.

## Questions you may be asked

**What is an API?**
A fixed set of addresses that one program uses to ask another for something. Here the web page asks the backend.

**Why check the inputs in the backend if the sliders already have limits?**
The page can be skipped: anyone can send a request straight to the backend. So the backend must never trust what it receives.

**Why is the recorded value not an input?**
It is the answer the model tries to predict. Giving it to the model would be cheating.

**Is it a problem that earlier values are inputs?**
No. They were known before the value we predict. For most players they are also the biggest part of the prediction, and we say so openly.

**What happens if the name is wrong or missing?**
Nothing breaks. The visitor still gets a prediction, similar players and charts, but no label.

**Why did you choose FastAPI?**
It uses Python, like our models, so they can be used directly. It also helps to check inputs, and it makes the test page at `/docs` by itself.
