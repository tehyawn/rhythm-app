# Difficulty across tempo: expected pass score of each level's reference player, per exercise and tempo,
# under the live v4 scoring (js/state.js MODES + js/scoring.js windowsFor), reproduced exactly.
# Optional "hands" term: spread grows as a hand nears its speed limit (assumption, see HAND_LIMIT).
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from model import Phi, A, B, PLAYERS, LEVELS
from math import sqrt

MODES = {
  'beginner':    dict(f=3.4, k=1.00, early=1.20, cap=45, pts=(100, 80, 50)),
  'learning':    dict(f=2.4, k=1.00, early=1.10, cap=32, pts=(100, 75, 40)),
  'practice':    dict(f=1.8, k=1.00, early=1.00, cap=22, pts=(100, 70, 30)),
  'performance': dict(f=1.3, k=0.95, early=1.00, cap=16, pts=(100, 55, 15)),
  'studio':      dict(f=1.0, k=0.85, early=1.00, cap=12, pts=(100, 40,  0)),
}
def windows(level, g):
    L = MODES[level]
    s = L['f'] * sqrt(A*A + (B*g)**2) * L['k']
    search = min(0.45 * g, 150)
    perfect = min(s, L['cap'])
    good = min(max(2.2 * s, perfect * 1.8), L['cap'] * 2.2)
    off = min(max(3.5 * s, good * 1.4), L['cap'] * 3.5)
    if level == 'beginner': off = search
    lim = lambda v: min(v, search)
    e = L['early']
    return dict(perfect=(lim(perfect*e), lim(perfect)), good=(lim(good*e), lim(good)), off=(lim(off*e), lim(off)), search=search)

# Sustainable speed per hand (strokes/s) for each level's reference player: an ASSUMPTION for illustration.
# Max tapping rates of 5-7 Hz are typical; the world's fastest drummer reached 10 Hz with one hand.
HAND_LIMIT = {'beginner': 3.5, 'learning': 4.5, 'practice': 5.5, 'performance': 6.5, 'studio': 7.5}
def hand_factor(level, rate):
    if rate is None: return 1.0
    x = rate / HAND_LIMIT[level]
    return 1 + x**6           # ~1 well below the limit, x2 at the limit

D_DRIFT = 0.006   # ASSUMPTION: extra spread per ms since the last click, for a professional (scaled by level)
def note_score(level, player, g, rate=None, bias_scale=1.0, e=None, tau=0.0):
    """g: scoring gap (ms). e: interval the player times from (default g). tau: ms since the last click."""
    fP, mu = PLAYERS[player]
    e = g if e is None else e
    sig = fP * sqrt(A*A + (B*e)**2 + (D_DRIFT*tau)**2) * hand_factor(player, rate)
    mu = mu * bias_scale
    w = windows(level, g)
    band = lambda k: max(0.0, Phi((w[k][1] - mu) / sig) - Phi((-w[k][0] - mu) / sig))
    pP, pG, pO = band('perfect'), band('good'), band('off')
    pts = MODES[level]['pts']
    return 100*pP + pts[1]*(pG - pP) + pts[2]*(pO - pG), pP, 1 - pO

# ---------------------------------------------------------------------------------------------------
# Exercises (same strings as js/data.js). Each onset's gap = distance to the nearer neighbouring onset
# (wrapping round the loop), as in start(). Hand rate = busiest hand's strokes per second.
GRID12 = lambda grid: 12 // grid
def parse(voices, grid, beats):
    steps = {}
    length = 0
    for v, s in voices.items():
        s = s.replace(' ', ''); length = max(length, len(s))
        for i, c in enumerate(s):
            if c == 'x': steps.setdefault(i * GRID12(grid), []).append(v)
    total = length * GRID12(grid)
    return steps, total

EX = {
  'q':     ('Quarter notes',            {'S': 'x---x---x---x---'}, 4, 'alt'),
  'e':     ('8th notes',                {'S': 'x-x-x-x-x-x-x-x-'}, 4, 'alt'),
  's':     ('16th notes',               {'S': 'xxxxxxxxxxxxxxxx'}, 4, 'alt'),
  't':     ('8th-note triplets',        {'S': 'xxxxxxxxxxxx'}, 3, 'alt'),
  'gal':   ('Gallop',                   {'S': 'x-xxx-xxx-xxx-xx'}, 4, 'alt'),
  'off':   ('Off-beat 8ths',            {'S': '--x---x---x---x-'}, 4, 'alt'),
  'dot':   ('Dotted 8th + 16th',        {'S': 'x--xx--xx--xx--x'}, 4, 'alt'),
  'sync':  ('Syncopated 16ths',         {'S': 'x--x--x-x--x--x-x-x--x-xx--x-x--'}, 4, 'alt'),
  'ss':    ('Single strokes (16ths)',   {'S': 'xxxxxxxxxxxxxxxx'}, 4, 'alt'),
  'ds':    ('Double strokes (16ths)',   {'S': 'xxxxxxxxxxxxxxxx'}, 4, 'alt'),
  'rock8': ('Rock beat, 8th hi-hats',   {'H': 'x-x-x-x-x-x-x-x-', 'S': '----x-------x---', 'K': 'x-------x-x-----'}, 4, 'kit'),
  'rock16':('Rock beat, 16th hi-hats',  {'H': 'xxxxxxxxxxxxxxxx', 'S': '----x-------x---', 'K': 'x-----x-x-------'}, 4, 'kit'),
}

def exercise_notes(key):
    name, voices, grid, hands = EX[key]
    steps, total = parse(voices, grid, 4)
    rels = sorted(steps)
    gaps = {}
    for i, r in enumerate(rels):
        prev = rels[i-1] if i > 0 else rels[-1] - total
        nxt = rels[i+1] if i < len(rels) - 1 else rels[0] + total
        gaps[r] = min(r - prev, nxt - r) if len(rels) > 1 else total
    notes = []
    for r in rels:
        for v in steps[r]: notes.append((r, v, gaps[r]))
    return notes, total, hands, voices

def hand_rate(key, bpm):
    """Busiest hand's strokes per second (steady-state average)."""
    notes, total, hands, voices = exercise_notes(key)
    beats = total / 12
    sec = beats * 60 / bpm
    if hands == 'alt':
        n = len({r for r, v, g in notes})
        return n / sec / 2                       # two hands share the notes
    # kit: hi-hat hand plays H; the other hand plays S
    return max(sum(1 for r, v, g in notes if v == 'H'), sum(1 for r, v, g in notes if v == 'S')) / sec

def pass_score(key, bpm, level, player=None, hands=True, sub=False, drift=True, detail=False):
    player = player or level
    notes, total, _, _ = exercise_notes(key)
    step_ms = 60000 / bpm / 12
    rate = hand_rate(key, bpm) if hands else None
    click = 6 if sub else 12                          # click spacing in steps (8th sub-click or beat)
    res = []
    for r, v, g in notes:
        since = r % click                             # steps since the last click
        gap = g * step_ms
        e = min(gap, click * step_ms) if since == 0 else gap
        tau = since * step_ms if drift else 0.0
        res.append(note_score(level, player, gap, rate, e=e, tau=tau))
    if detail: return res
    return sum(x[0] for x in res) / len(res)

TEMPI = list(range(30, 245, 5))
if __name__ == '__main__':
    out = {}
    for lvl in ['beginner', 'practice']:
        out[lvl] = {k: [round(pass_score(k, t, lvl), 1) for t in TEMPI] for k in EX}
    for lvl in ['beginner', 'practice']:
        print(f'\n== {lvl}: expected pass score of the reference player, by tempo ==')
        print(f'{"":26s}' + ''.join(f'{t:5d}' for t in TEMPI[::2]))
        for k in EX:
            print(f'{EX[k][0]:26s}' + ''.join(f'{v:5.0f}' for v in out[lvl][k][::2]))
