# How ratings work

The short, plain version of how a number gets on your card and why it moves. [DESIGN.md](DESIGN.md)
§4 and §5 hold the full rules and the reasoning.

## What the numbers mean

Ratings run **25 to 100**, compared with other adults your age.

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

## Where a starting rating comes from

- **The scout (Premium):** AI-written questions about what you actually do, a short follow-up chat,
  then a rating for every attribute with a reason. With little evidence it stays near 60.
- **The Combine (Free, or by choice):** standard questions with fixed scores. An attribute's rating
  is the average of its answers, or 60 with none.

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
