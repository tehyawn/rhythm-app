# Difficulty calibration

`model.py` simulates a reference player at each level (timing spread and average placement) and computes
expected score, Perfect share and miss rate for a set of windows. `current.py` reproduces the v3 settings
before recalibration. The recalibrated settings live in `js/state.js` (`MODES`) and `js/scoring.js`
(`windowsFor`).

Reference players (spread relative to a professional drummer, average placement):
Beginner 3.8x / −25 ms, Learning 2.6x / −15 ms, Practice 1.8x / −8 ms, Performance 1.3x / −4 ms, Studio 1x / −3 ms.
Professional spread: sqrt(6.8² + (0.0167 × gap)²) ms — about 7 ms on fast notes, 18 ms at a one-second gap.

These are modelling assumptions informed by published timing research, to be re-tuned with real players.

## Difficulty across tempo

`progression.py` uses the same reference players to work out the expected pass score for each exercise at
every tempo under the live scoring. `js/difficulty.js` runs the same model in the app. Two extra assumptions,
both to be tuned with real players:

- **Hand speed.** Spread grows as the busiest hand nears a sustainable speed (strokes per second per hand):
  Beginner 3.5, Learning 4.5, Practice 5.5, Performance 6.5, Studio 7.5. Spread doubles at that speed.
- **Distance from the click.** Notes between clicks drift slightly: extra spread of 0.006 × the time since the
  last click for a professional, scaled by level. An 8th-note subdivision click gives on-beat notes a nearer anchor.

The result: sparse rhythms get harder as they slow down (for quarter notes, below about 90 BPM) and busy ones
get harder as they speed up. The app suggests tempos inside each exercise's easiest range, and its step-up
and ease-off offers move in whichever direction is actually harder or easier.
