# Stage 5: the website, in plain language

This stage turned the design into a real website. A visitor picks a player or sets 17 stats, and the page shows the predicted value, a label, five similar players and three charts.

The website is the **frontend**: the part that visitors see and click. The [backend](3-backend.md) makes the predictions. The page only asks for them and shows the answers.

## What it is built with

| Tool | What it does |
|---|---|
| **React** | Draws the page again whenever something it remembers changes, such as a stat |
| **Vite** | Runs the website on your computer, and passes questions on to the backend. It also builds the pages for the online version |
| **Downshift** | Makes the player search work well with a keyboard |
| **Plain CSS** | Colours, sizes and layout |

The charts are drawn without a chart library. They are simple shapes, so we could match the design exactly and explain every line.

## Where things are

Everything is in `frontend/src`.

| File | What it does |
|---|---|
| `App.jsx` | Puts the page together and remembers the stats, the open slide and the open group of stats |
| `inputs.js` | Knows which numbers are possible |
| `prediction.js` | Asks for a prediction and knows whether it still fits the stats |
| `api.js` | Talks to the backend |
| `yearChart.js` | Calculates where everything goes in the first chart |
| `text.js` | Holds the words on the page, except for texts that come from the backend |
| `components` | The parts that you see, such as a slider or a chart |

## One change, from the slider to the result

Bukayo Saka is chosen. His prediction is €134.3m, with the label "Undervalued". A visitor now changes his goals from 0.28 to 0.50 per 90 minutes.

1. **The slider reports the new number.** The page checks it first. Goals can't be higher than shots on target, and Saka has 1.09 of those, so 0.50 is fine. A goal number of 1.5 would move to 1.09, with a reason.
2. **The page stores the number.** React draws the page again.
3. **The label disappears at once.** The old prediction was made for 0.28 goals, so it no longer fits. It fades, and "Updating" stands next to it.
4. **The page waits for 0.2 seconds.** While somebody drags a slider, the number changes many times. The page asks only after a short pause.
5. **The page asks the backend.** It sends all 17 stats. It also sends Saka's ID, so that he is left out of his own list of similar players.
6. **The answer arrives.** The new prediction is €141.8m. The backend sees that these are not Saka's real stats, so it sends no label and no recorded value.
7. **The page shows the answer.** "Hypothetical stats" takes the place of the label, and the charts change too.

"Reset" brings back the real stats. The page then asks again, and the label returns.

## How the page knows when a label must go

This is the most important rule of the website: **a label may only stand next to the real stats of a real player.**

The page keeps every answer together with its question: which stats, which player, and whether a name was typed. Each time it draws, it compares that question with what is on the screen now.

- **Everything is the same:** the answer is current, and a label may be shown.
- **Something is different:** the answer is old. The label and the recorded value go away, without waiting for the backend.
- **Another player was chosen:** the old answer goes away completely.

Late answers are safe too. If a visitor changes a stat while an answer is on its way, that answer is ignored.

## One number, from the backend to its place on a chart

The backend sends Saka's prediction as `predicted_value_eur: 134303881`. This is how it finds its place in "Value over the year":

1. **Find the highest amount in the chart.** Here it is the top of the usual range, €153.6m.
2. **Add 6% of space above it.** The top of the chart now stands for €162.8m.
3. **Work out the share.** 134.3 divided by 162.8 is about 0.825, or 82.5%.
4. **Turn it into a height.** In a laptop window of 1366 by 720 pixels, the drawing has 228 units between €0 and the top. 82.5% of 228 is about 188, so the brown dot is 188 units above the €0 line.

The words next to it use the same number, written as "€134.3m".

In a larger window the drawing is taller, and the page works out the heights again. The share of 82.5% stays the same.

**Read the amounts, not only the height.** The scale fits itself to each player. With 0.50 goals the prediction rises to €141.8m, but the scale grows as well, and the dot stays at the same height. The number and the lines behind it show the change.

## When something goes wrong

| What happens | What the page does |
|---|---|
| The backend is not running | Shows the command that starts it, and "Try again" |
| It stops in the middle | Keeps the stats, and marks the old prediction "Not updated" |
| It doesn't answer | Gives up after 10 seconds and says so. The online version waits 30 seconds, because a free host is slower |
| A name is not in the list | Suggests another spelling and says who is in the list |

The page checks numbers to help the visitor. The backend checks them again, because anyone can send it a request without using the page.

## A mistake that we found late

Every part had passed its own tests. Then a reviewer used the whole site with a backend that had stopped, and found this:

1. Choose Saka. Ludovic Blas is in his list of similar players, with a recorded value of €10m.
2. Load the stats of Blas, and then change them.
3. The old list was still there. It showed Blas with his recorded value, although his stats were now made up.

The list was right for Saka, and loading Blas worked. **Only together did they break the rule.** Now the old answer goes away when another player is chosen, and a test repeats these steps.

## How it was checked

- **More than 310 automatic tests** cover the website. In more than half of them, a pretend visitor clicks and types on the page.
- **All 1,483 players** were checked in the first chart at six widths, with and without the recorded value. From common phone width up, no text covers other text. On a very narrow phone (320 pixels), this happens in 6 of 2,962 drawings. A line can also cross an amount on a phone: in 1 or 2 drawings at common phone widths, and in 8 on a very narrow one.
- **The whole site was used with the real backend:** with a mouse, with only a keyboard, at laptop and phone size, and while the backend was stopped and started again.
- **A separate reviewer** tested every part and then the whole site. The first answer for the whole site was "not ready". After the fixes it was "ready".
- **The new Stats, Value and Similar pages** had one review. The answer was "not ready", with nine problems. Eight are fixed, and the ninth is the rare line through an amount. The reviewer has not seen these fixes.

## Limits to be honest about

- It has not been tried on a real phone, with a screen reader, or in Firefox or Safari.
- Nobody outside the project has tested it.
- The [online version](https://footstatseval.onrender.com) runs on a free host. It sleeps after 15 minutes without visitors, and then needs about a minute to wake up.
- Reloading the page clears the stats, because nothing is saved.
- With very large text on a small phone, a few long names are cut off.

## Questions you may be asked

**What happens when I move a slider?**
The page checks the number, stores it and removes the label. After 0.2 seconds without another change, it asks the backend and shows the new prediction.

**Why does the page show only one group of stats?**
All 17 inputs together looked crowded. With four groups, each slider has more room. If a stat in a closed group needs attention, its group button says so.

**Why does the page wait before it asks?**
Dragging a slider makes many small changes. One question after a short pause is enough, and the backend is not flooded.

**Why does the label disappear before the answer arrives?**
It belongs to the old stats. The page doesn't need the backend to know that the stats are different.

**Does the website make the prediction?**
No. The trained model runs in the backend. The page sends 17 stats and shows what comes back.

**Why are the words in one file?**
You can find, check and change them in one place. Some texts, such as the short help for each stat, come from the backend.

**Why test the whole site if every part has tests?**
Some mistakes only appear between the parts. The old list with Blas in it is an example.

**What would you improve next?**
I would test it on real phones and with a screen reader, and watch a few people use it without helping them.
