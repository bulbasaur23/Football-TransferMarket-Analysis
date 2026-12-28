# Website design

This file says how the website looks, what it says, and how it behaves.
The working sample is [full-design.html](full-design.html). Open it and use the menu at the top to see every state.
If this file and the sample disagree, ask the project owner. Don't guess.

The website is called **FootStatsEval**, written exactly like this.

## The idea

One player, one question: what is this player worth?
The website opens on that question, with a search for a player.
Behind it, the page is split into four slides, so each one shows a single thing.

| Slide | What it answers |
|---|---|
| Stats | Who is the player, and what are the numbers? |
| Value | What does the model predict, and is the player undervalued or overvalued? |
| Similar | Who has a similar style? |
| Why | What pushed the prediction up or down? |

Rules for every slide:

- The player's name or the result is the biggest thing.
- Short sentences. Longer explanations stay closed until someone opens them.
- Colour never carries a meaning alone. There is always a word or a shape too.
- No player photos and no club badges, because those need permission.

## Colours

| Name | Code | Used for |
|---|---|---|
| Dark green | `#0e3325` | Background |
| Deep green | `#08251a` | Phone tabs, messages, text on brown buttons |
| Track green | `#1f4f3c` | Slider tracks, thin lines, chosen row |
| Edge green | `#7aa892` | Borders of buttons and boxes |
| Cream | `#f8efd9` | Text, labels, the player you compare with |
| Quiet green | `#c3d6c6` | Less important text |
| Whiskey | `#b87333` | Bars and slider fill |
| Light whiskey | `#d9a066` | The prediction, changed numbers, main button |
| Range | `#3f452a` | The fan for the usual range |
| Area green | `#184a37` | The filled area below the line in the year chart |
| Error | `#ffb59f` | Errors only, always with words |
| Small helpers | `#28604a` `#174431` `#568a72` `#e9ddc0` | Chart lines, a row under the mouse, edges of tracks and boxes, a name under the mouse |

In the first two charts, whiskey is this player or the prediction, and cream is the market value or the other player. On the Why slide, whiskey is up and cream is down.

## Text

- Headings and numbers: Franklin Gothic Medium. Other text: Franklin Gothic Book.
- These fonts belong to Windows and can't ship with the project. The website uses Libre Franklin instead, a free font that looks very similar. It is under the SIL Open Font License, and the licence text is in `frontend/public`.
- Normal text is 19 px. Nothing is smaller than 16 px, also inside charts. Charts are drawn at their real size and are not shrunk.
- Sizes are set in `rem`, so the page follows a larger text setting in the browser.

## Layout

| | Wider than 60 em (960 px) | 60 em or less |
|---|---|---|
| Tabs | At the top | At the bottom, always in view |
| Stats | Four groups on the left, the inputs of the open group in two columns on the right | The groups as four buttons, the inputs below in one column |
| Value | The amount, the label next to it, and the chart across the whole page | One column |
| Similar | Two players head to head, the five players in a row below | Head to head, the five players as a list |
| Prediction on the Stats slide | Large, top right | In the top bar. The small tag stands above the amount, so the bar keeps its height |

- The limit is in `em`, so a laptop with very large text gets the phone layout.
- The content is at most 1,260 px wide.
- At 1366 by 720 px, every slide fits without scrolling. An error message or an opened table can make it longer. At 961 by 720 px, some Value and Similar slides scroll by up to about 30 px.
- Nothing scrolls sideways at 360 px.

## Parts

**Player search.** The name is a large text box. The list shows club, position and birth year, because some players share a name. It cleans names in the same way as the backend: no capitals, accents, apostrophes or hyphens. A player is chosen only with a click or Enter, never by leaving the box.

**Groups of stats.** The Stats slide shows one of four groups at a time: Attacking, Defending, Playing time, The player. A whiskey line marks the open one. Each button says what is in the group, or what needs attention, the most urgent first: "Fix the minutes", "4 of 6 set", "2 changed". The form keeps its height, so nothing jumps when another group opens. "See the value" opens the group with the wrong number, otherwise the one with the first missing stat. The open group stays when another slide opens, and Clear goes back to the first one.

**Slider.** All 15 number inputs look the same:

- the label is on the left and the exact number, which can be typed, on the right
- the fill and the handle are whiskey
- a thin cream line shows the numbers of the middle half of players: "Half of all wingers are in this range"
- when a real player's number is changed, the number turns light whiskey and a small upright mark stays at the real number
- not set yet: an empty round handle and the words "Not set"

Market value sliders are uneven, so small values are easy to set. Position and league are lists.

**Typing.** A number counts after Enter, or when the box is left. If another slider is moved first, the typed number counts before it. Escape brings the old number back. In a value box, "725,000" and "725k" are the same amount, and a number below 10,000 without a comma means millions. A finger that starts on a slider but scrolls the page sets nothing.

**Help.** Each input has a short help text from `/api/options`. On a laptop it appears under the sliders, in two lines at most, or three on a small laptop. On a phone it appears under the box that is being edited, and the page scrolls until the whole field is visible above the tabs. Messages about a wrong number follow the same rule. If the number is in a group that is not open, the message names the stat, such as "Crosses: The highest possible is 13.50.", and a phone shows it below the inputs. When a box is left, the page does not scroll to its message, because then a tap on something else would miss.

**Label.** A filled cream box with an icon and a word. The icon is a dot left of, inside or right of a box: below, inside or above the usual range.

**Hypothetical tag.** A dashed outline with a pencil and normal-weight text. It must never look like a label.

**Main button.** Light whiskey with dark text. One per slide. Other buttons have only an outline, "Try again" too.

**Old result.** When a result no longer fits the numbers, it fades and the word "Updating" or "Not updated" stands next to the amount, on every slide. It keeps the numbers it was made with, so old results and new numbers are never mixed.

## Charts

All three have a short summary above them and a table that can be opened.

1. **Value over the year** (Value). It goes across the whole page, and its height follows the window. A cream line goes from last year to mid-season to the recorded value, called "Transfermarkt", and the area below it is filled down to €0. The prediction is a whiskey dot at the end of a dotted line, and the usual range opens towards it like a fan. Without a label there is no recorded value, no point, no gap and no empty space for one. The filled area then goes on to the prediction.
2. **Head to head** (Similar). Two bars for each of the eight stats, which grow outwards from its name: whiskey to the left for this player, a cream outline to the right for the other one. Ranks go from 0 to 100 within the position, for 2025/26. Players with the same number count as half below, half above. The example under the title uses the first stat that is above 0, because nobody is behind a player with 0 goals.
3. **What moved the prediction** (Why). Seven bars, longest first. Down is a cream outline on the left, up is whiskey on the right. "Typical" means the seasons 2017/18 to 2024/25. League is compared with the middle of the five leagues. If no part changes anything, the title says so and names no part.

**Amounts in the first chart.** Each amount next to a dot goes where no line and no other text is in the way: above the dot, otherwise below it or beside it. On a phone, a very steep line can leave no free place, but that is rare. The chart is drawn again when the size of its box changes. Opened tables stay open, separately for each slide.

## Amounts

- One decimal in millions, such as €134.3m. Under a million: €933k.
- If two different amounts would look the same, all amounts on the slide get more decimals. Example: a value of €2m against a range that ends at €1,988,082 is shown as €1.99m.
- An effect that is too small to show is "under €0.1m", not "€0".
- A gap that is too small to show is "almost exactly as predicted".
- Sliders and the spoken update say "million euros", not "m".

## Opening page

The question, the player search and a football pitch. Each player is one dot, in the area of their position.

- The exact spot of a dot is random, and the page says so. A dot never shows where someone really played.
- While someone types, the matching players light up, and the name of the highlighted player stands next to their dot.
- A player is chosen only with a click or Enter, never by leaving the box. If only one player matches, Enter picks them at once.
- Picking a player leads to the slides. "Set the stats yourself" opens the Stats slide.
- The name FootStatsEval leads back to the opening page. The stats stay, and the browser's Back button works too.
- On a phone, the pitch stands upright under the search, with the attack at the top.

| State | What the page says |
|---|---|
| Players are loading | "Loading players" in the search box, an empty pitch |
| Ready | "Each dot is one of our 1,483 players, placed by position. The exact spot is random." |
| Typing | "3 players found". If stats are already set, also: "Picking a player replaces the stats you have set." |
| More than 50 players match | "1,262 players found. These are the first 50." |
| Enter while several match and none is highlighted | The list stays open |
| Name not in the list | The same words as on the Stats slide |
| No player list | "The player list is missing. Set the stats yourself." |
| No form either | "The backend has to run first." or "The server had a problem.", because then nobody can set stats |

## Every state and its words

### Stats

| State | What the page says |
|---|---|
| Nothing set | "Find a player". "Optional. A player fills in all the stats, or you can set them yourself." "0 of 17". "Set all 17 stats to get a prediction." |
| Some set | "Still needed: ..." with up to four names. If more are missing: three names and how many more |
| Typing | "2 players found". If stats are already set: "Picking a player replaces the stats you have set." |
| Name not in the list | "... is not in our list. A shorter name or another spelling may help. The list has outfield players from the top five leagues with at least 900 minutes in the year to June 2026. You can still predict without a player." |
| Name typed but not chosen, although the list has it | "Pick a player from the list, or keep going without one." |
| Player chosen | "Arsenal, winger, 24 years old. Stats from the year to June 2026." |
| Name changed afterwards | The link to the player goes, the numbers stay |
| Player chosen, box clicked again | The whole name is selected, so typing starts a new search. No list opens |
| One change | "Goals: 1.09, really 0.28" and a Reset button. Reset brings the real stats back |
| More changes | "4 changes: goals, assists, minutes and age". If there are more: three names and how many more |
| Anything set or typed in the search box | A Clear button. It empties the whole form and puts the cursor in the search box |
| Number that isn't possible | It moves to the nearest possible number and says why: "Goals can't be higher than shots on target (1.09)." |
| Something typed that is not a number | "Please type a number." and the old number comes back |
| Changing the league makes the minutes too high | "This league has 34 matches, so minutes can't be higher than 3,060." No new prediction until it is fixed |
| The backend refuses a number (422) | The backend's own message, in the same place |
| All set, first prediction on its way | "17 of 17" and "Working out the value." |
| All set, first prediction failed | "No prediction yet." |

### Value

| Case from the backend | What the page shows |
|---|---|
| `labelled` | "Bukayo Saka, predicted value". Undervalued, Fairly valued or Overvalued. "Transfermarkt said €110m on 3 June 2026, €24.3m less than predicted." |
| `hypothetical` | The dashed tag. "Made-up stats get no label." Reset button |
| `no_name` | "No label. Pick a player to compare with a real market value." |
| `unknown_name` | "No label. ... is not in our list. A shorter name or another spelling may help. The list has outfield players from the top five leagues with at least 900 minutes in the year to June 2026." |
| `unknown_name`, but the list has that name | "No label. Pick a player from the list to get a label." |
| `no_recorded_value` | "No label. We have no market value for ... from summer 2026." |
| Warning `outside_seen_range` or `few_examples` | "This prediction is less certain", with the backend's reason inside |

The usual range is explained under the chart: "About two in three players fall inside."

Every label has "Not a buying tip" under it. It explains that the prediction rests mostly on earlier market values, and that expensive players are called overvalued more often and cheap ones undervalued.

### Similar

| State | What the page says |
|---|---|
| Normal | "Bukayo Saka plays like Ludovic Blas", with club, league and age below each name, and "Similar style, not similar quality" above the five players |
| Changed stats, or no player | "Your stats look like ...", without club, league and age on the left |
| Exactly a real player's stats, without choosing the player | "Your stats have the same style stats as ..." |
| Warning `nobody_similar` | "... is closest to ..." and "No real player is really like this". When another player in the list is picked: "... compared with ..." |
| "How the ranks work" is opened | The table with ranks and numbers, how a rank is counted, and the style group |

"Use ...'s stats" loads the chosen similar player and goes back to Stats.

### Why

"Earlier market values move this prediction most", "For Bukayo Saka, they add €111.1m compared with a typical winger.", and "This shows how the model works, not what causes a real price. The bars do not add up to the prediction, because the parts affect each other." Both sentences always show, also with the table closed.

### Waiting and problems

| State | What the page does |
|---|---|
| Page is loading | "Loading players", empty tracks, no controls |
| Player is loading | "Loading Cole Palmer's stats" |
| Another player is chosen | The old result goes at once, on every slide. The new player may stand in the old list with their real value |
| Prediction is updating | The old number fades and says "Updating". **The old label and recorded value go at once** |
| First prediction is loading | "Working out the value" with empty shapes |
| First prediction fails | "No prediction yet" with the reason, such as "The server had a problem." or "Fix the minutes first." |
| Stats missing, on another slide | Says what will be there, how many stats are missing, and a button back to Stats |
| Backend isn't running at the start | "The backend isn't running. Start it in the project folder, then try again." with the command, a copy button and Try again |
| Backend stops later | "The backend stopped answering. Your stats are safe." The old number stays faded and says "Not updated". The notice stays until an answer arrives, so the page doesn't jump with every change |
| Player list didn't load | "The player list didn't load. You can still set the stats yourself." |
| One player didn't load | "Cole Palmer's stats didn't load. Your own stats haven't changed." |
| Server error | "Something went wrong on the server. Your stats are safe. Please try again." |

## Rules that must not break

1. When any stat is changed, the recorded value, its date, the gap and the label are nowhere on the page, also not in a table, in a slide that isn't open, or in the text for screen readers. They go at once, not after a pause.
2. A label is shown only for an answer that belongs to the numbers on the screen.
3. The two warnings about certainty and similarity are never dropped.
4. Nothing the user typed is lost because of an error.

## For everyone

- Everything works with a keyboard. Arrow keys move sliders, Page Up and Page Down move them ten steps, Home and End go to the limits.
- The focus ring is always visible. After "Try again", the focus goes to the slide.
- After a change, a screen reader hears the new prediction after a pause of 0.8 seconds.
- On a phone, buttons, boxes and sliders are at least 44 px high.
- Movement is short and only answers an action. It is off when the computer asks for less motion.

## Only in the sample

- The cream strip at the top with "Design sample, show" is not part of the website.
- The sample holds saved backend answers for 36 players. Most changes work only for Bukayo Saka, one at a time. For others it says that this sample has no saved answer.
- "Try again" and "Copy command" show what the buttons are for. There is no real connection.

## Still open

- `/api/options` lets the matches slider start below 10, but 900 minutes need at least 10 matches. The sample starts it at 10.
- On a 360 px phone with doubled text, the long position name is cut off in its closed list.
- Not tested on a real phone, with a screen reader, or in Firefox and Safari.
