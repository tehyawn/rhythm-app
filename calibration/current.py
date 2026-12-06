# The live v3 configuration, reproduced exactly.
import sys; sys.path.insert(0, '/home/claude/calib')
from model import *
MULT = {'beginner':2, 'learning':1.5, 'practice':1, 'performance':0.75, 'studio':0.5}
clamp = lambda v, lo, hi: min(hi, max(lo, v))
def windows_current(level, g):
    m = MULT[level]
    absMin = 4 if level == 'studio' else 5
    search = min(0.45 * g, 150)
    perfect = max(clamp(0.08*g, 5, 15) * m, absMin)
    good = max(clamp(0.20*g, 12, 35) * m, perfect + 3, 8)
    off = min(max(clamp(0.35*g, 20, 60) * m, good + 3), search)
    if level == 'beginner': off = search
    sym = lambda v: (v, v)
    return {'perfect': sym(perfect), 'good': sym(good), 'off': sym(off), 'search': sym(search)}
POINTS_CURRENT = {l: (100, 70, 30, 0) for l in LEVELS}
if __name__ == '__main__':
    print('CURRENT: reference player at its own level -> score / Perfect% / Miss%')
    for lvl in LEVELS:
        row = []
        for name, g in SCEN:
            sc, pf, ms = expected(windows_current(lvl, g), POINTS_CURRENT[lvl], PLAYERS[lvl][1], sigma(lvl, g))
            row.append(f'{sc:5.1f}/{pf*100:3.0f}%/{ms*100:3.0f}%')
        print(f'{lvl:12s}', ' | '.join(row))
    print('\nCURRENT: every reference player at every level (avg score over the 4 tempos)')
    print(' ' * 12, ''.join(f'{l[:8]:>10s}' for l in LEVELS), '   <- difficulty')
    for pl in LEVELS:
        cells = []
        for lvl in LEVELS:
            sc = sum(expected(windows_current(lvl, g), POINTS_CURRENT[lvl], PLAYERS[pl][1], sigma(pl, g))[0] for _, g in SCEN) / len(SCEN)
            cells.append(f'{sc:10.0f}')
        print(f'{pl:12s}', ''.join(cells))
    print('\nCURRENT windows (Perfect/Good/Off, ms):')
    for lvl in LEVELS:
        print(f'{lvl:12s}', ' | '.join(f"{windows_current(lvl,g)['perfect'][0]:4.1f}/{windows_current(lvl,g)['good'][0]:4.1f}/{windows_current(lvl,g)['off'][0]:5.1f}" for _, g in SCEN))
    print('\nReference player spread sigma (ms):')
    for lvl in LEVELS: print(f'{lvl:12s}', ' | '.join(f'{sigma(lvl,g):5.1f}' for _, g in SCEN))
