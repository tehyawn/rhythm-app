# Difficulty calibration

`model.py` simulates a reference player at each level (timing spread and average placement) and computes
expected score, Perfect share and miss rate for a set of windows. `current.py` reproduces the v3 settings
before recalibration. The recalibrated settings live in `js/state.js` (`MODES`) and `js/scoring.js`
(`windowsFor`).

Reference players (spread relative to a professional drummer, average placement):
Beginner 3.8x / −25 ms, Learning 2.6x / −15 ms, Practice 1.8x / −8 ms, Performance 1.3x / −4 ms, Studio 1x / −3 ms.
Professional spread: sqrt(6.8² + (0.0167 × gap)²) ms — about 7 ms on fast notes, 18 ms at a one-second gap.

These are modelling assumptions informed by published timing research, to be re-tuned with real players.
