# Stage 4: the design, in plain language

This stage decided how the website looks, what it says and what happens when something goes wrong. At that point, no real page had been built.

We made a **sample page** first: [full-design.html](../design/full-design.html). It looks real, but its answers were saved from the backend in advance. Changing a sample is much quicker than changing a finished website.

The exact colours, sizes and messages are in [DESIGN.md](../design/DESIGN.md). This document explains the reasons.

**Three pages look different now.** After the website was finished, we changed Stats, Value and Similar. The sample still shows their old layout. This document describes the new one.

## How we got here

1. **The first two designs were rejected.** One looked like a pink newspaper and the other like a stadium scoreboard. They were the same page in two colours, and visitors saw 17 inputs before anything interesting.
2. **Then came three really different looks.** The chosen one was dark, with a huge player name.
3. **It was improved in steps.** It got four slides, then dark green, cream and whiskey brown, and then one matching set of sliders.
4. **The full version was reviewed twice.** The first review found serious problems, so it was not accepted. After the fixes, the second review was positive.
5. **Three pages got more room.** On the finished website, Stats and Similar looked crowded, and the graph on Value was small. We drew two drafts for each page, chose one and built it.

## Four slides, four questions

| Slide | Question |
|---|---|
| **Stats** | Who is the player, and what are the numbers? |
| **Value** | What is the prediction, and is there a label? |
| **Similar** | Who plays in a similar style? |
| **Why** | What moved the prediction? |

One long page would show 17 inputs, a label and three charts together. With slides, a visitor answers one question at a time. In a laptop window of 1366 by 720 pixels, each slide fits without scrolling. In a smaller window it scrolls.

**The weak side:** you cannot see the sliders and all the charts at the same time. That is why the predicted value stays visible on every slide.

## The main choices

### The sliders
- **Only one group is open at a time.** The 17 inputs are split into Attacking, Defending, Playing time and The player. This leaves room for large sliders. The weak side is that you can't see all 17 together, so each group button says if something inside needs attention, such as "Fix the minutes".
- **Every number can also be typed.** Dragging is quick, but hitting exactly 0.31 is hard.
- **A thin line shows what is normal.** Half of all wingers are inside that line, so a visitor can see whether a number is high or low.
- **Impossible numbers are stopped, with a reason.** If Saka's goals are set to 1.5, they move to 1.09, because goals can't be higher than shots on target.

### The colours
In the first two charts, brown means this player or the prediction. Cream means the market value or the player you compare with.

Some people cannot tell certain colours apart, so **colour never carries a meaning alone**. A label also has a word and an icon. In the comparison chart, one bar is filled and the other is only an outline.

Cream text on the green background has a contrast of about 12 to 1. The common accessibility rule (WCAG AA) asks for at least 4.5 to 1.

### The label and the "Hypothetical stats" tag
| | Label | Tag |
|---|---|---|
| **Example** | Undervalued | Hypothetical stats |
| **Shape** | Filled box | Dashed outline |
| **Meaning** | A real player's value was compared | The stats are made up, so nothing was compared |

They must look different. If the tag looked like a label, a visitor could think it is a fourth verdict.

When a stat changes, the old label and the recorded value disappear **at once**, before the new prediction arrives. Otherwise the page would show a real player's label beside made-up stats.

### "Not a buying tip"
These words stand on the Value page whenever there is a label. A click opens the explanation. The prediction rests mostly on earlier market values. The model also tends to call expensive players overvalued and cheap ones undervalued. A label is a reason to look closer, not advice.

## Why each chart looks the way it does

**Value over the year** is a line, because it shows change over time. It goes from last year to mid-season to the recorded value, which the chart calls "Transfermarkt". The prediction is a brown dot at the end of a dotted line. The usual range opens towards it like a fan, because the end of the year is the uncertain part. About two in three players fall inside a range like that. The chart uses the whole width of the page, because it is the main picture there.

**Head to head** uses pairs of bars, because it compares two players. The bars grow outwards from the name of each stat, like the match stats on TV. They show ranks from 0 to 100, not the raw numbers. Saka has 4.94 crosses but only 0.28 goals per 90 minutes, so on one scale the goals bar would almost disappear.

**What moved the prediction** uses bars from a zero line, longest first, because some parts push the value up and others push it down. The first bar is the main answer.

Every chart also has a short summary and a table. The table helps people who can't see the chart, and anyone who wants the exact numbers.

## When something goes wrong

The sample shows 29 situations, not only the good ones. Three rules guided them:

1. **Say what happened and what to do.** For example: "The player list didn't load. You can still set the stats yourself."
2. **Never lose the visitor's stats.** An error does not empty the form.
3. **Never show an old answer as if it were new.** It fades, and "Updating" or "Not updated" stands next to it.

## How it was checked

- A separate reviewer compared 316 saved answers with the real backend. All were the same.
- We looked for a label or recorded value left behind after a stat was changed, also in hidden parts of the page. The first review found such a mistake. After the fix, more than 5,000 changes left nothing behind.
- We checked the layout from a small phone (360 pixels wide) to a laptop, and with text twice as large. Only one long position name is cut off, on the smallest phone with the largest text.
- It also works with only a keyboard.

## Limits to be honest about

- It has not been tried on a real phone, with a screen reader, or in Firefox or Safari.
- Nobody outside the project has tested it. Real visitors may find something confusing that we did not notice.
- The sample is not connected to the backend. It has saved answers for 36 players.
- There are no player photos or club badges, because those usually need permission.

## Questions you may be asked

**Why did you make a design before building the website?**
Mistakes are cheaper to fix in a sample. We threw away two designs without losing any website code.

**Why slides instead of one page?**
There are 17 inputs and three charts. Slides show one question at a time, and the prediction stays visible on all of them.

**Why does the tag have a dashed outline?**
So that nobody mistakes it for a label. It means that the stats are made up.

**Why show ranks instead of the real numbers?**
Goals and crosses have very different sizes. Ranks put them on the same scale from 0 to 100. The real numbers are in the table.

**How did you think about people with disabilities?**
There is a word or shape beside every colour, strong contrast, full keyboard use and a table for every chart. It still needs a test with a real screen reader.

**What would you improve next?**
I would watch a few people use it without helping them, and test it on real phones.
