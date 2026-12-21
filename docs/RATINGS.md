# How ratings work

The short, plain version of how a number gets on your card and why it moves. [DESIGN.md](DESIGN.md)
§4 and §5 hold the full rules and the reasoning.

## What the numbers mean

Ratings run **25 to 100**, compared with other adults your age (or people your age, if
you're under 18).

| Rating | Meaning | Tier |
|---|---|---|
| 25 | The floor: nothing happening in this area | Developing |
| 40 | Well below typical | Developing |
| 50 | Below average, with real gaps | Solid |
| **60** | **A typical adult** | Solid |
| 70 | Clearly above average, with visible results | Strong |
| 80 | Top 15% or so | All-Star |
| 85 | Top 5% or so | All-Star |
| 90 | Top 1% or so by real-world standards | Elite |
| 95+ | Elite or professional, with clear evidence | Elite |

Most people are average at most things, so a typical card sits mostly in the 50s and 60s.

## How your Overall is built

- You choose categories (Fitness, Career…), each split into attributes (Cardio, Strength…).
- Only the lowest level holds real ratings. Everything above is a weighted average of what's below
  it, up to your Overall.
- Weights say how much each piece counts next to its siblings.

## What we ask first, and what it does

| You tell us | What it does | What it doesn't do |
|---|---|---|
| Date of birth (required) | Sets who the AI compares you with. Under 18 keeps your card private; under 13 can't play | Show up anywhere: only you see it |
| Work, education, country, region (optional) | Helps the AI ask better questions and read your answers in context | Raise or lower a rating. A title, degree or place is worth nothing by itself |
| Life areas and goals | Decide what gets measured and how much it counts | Earn points |

**Goals come in two kinds, and both count.** Long-term goals (where you want life to go) mostly shape
your categories and their weights. Short-term goals (the next six months) mostly raise the
attributes they depend on. Free players' weights start at 5, plus 2 for each long-term goal and 1
for each short-term goal in that area.

**Setting a goal never moves a rating. Working toward it does:** when you log real progress, the
daily recap counts it for the attributes it builds. Your goals live in your Scouting Report, where
you can change them any time.

The order: you → goals → a chat about why they matter (Premium) → your tree and its weights →
questions → your starting ratings.

## Where a starting rating comes from

- **The scout (Premium):** AI-written questions about what you actually do, a short follow-up chat,
  then a rating for every attribute with a reason. With little evidence it stays near 60.
- **The Combine (Free, or by choice):** standard questions with fixed scores. An attribute's rating
  is the average of its answers, or 60 with none. These scores are the same at every age.

## What moves a rating

| Source | When | Limit |
|---|---|---|
| Daily recap | After each day you log | ±3 per attribute |
| Weekly review | After each week | ±5 per attribute, to correct the recaps |
| Decay | When you neglect an attribute past its grace days | A little a day, never below its floor |

The AI judges the evidence; code only checks and caps it. Pauses (vacation, injury) stop decay.

## Why you can trust the history

Every change is a row in a ledger with a source and a reason, and a rating is the sum of its rows.
Re-running a day cancels that day's old rows and writes new ones. Nothing is overwritten.

At a new season, ratings carry over exactly. Growth seasons count only the points you gained;
Souls seasons turn what you earn into levels. The rating runs underneath both.

## The December 2026 scale update

A typical adult used to be 50 on a 0-100 scale. Every rating was restated once: 0 became 25, 50
became 60, 70 became 75, 80 became 82.5, and 90+ stayed put. Finished seasons were restated too, so
they compare fairly. It shows in your activity as a "Ratings Update" and counts as neither growth
nor a gain.

## Decided but not built yet

Smaller gains near the top, league-wide calibration at season rollover, and verification for 90+
ratings (DESIGN.md §4.8).
