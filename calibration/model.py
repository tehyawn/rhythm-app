# Difficulty calibration model.
# A "reference player" at each level hits with offsets ~ Normal(bias, sigma(gap)), where sigma follows
# scalar timing plus a motor floor: sigma(g) = f_L * sqrt(a^2 + (b*g)^2), fitted to a professional drummer
# (about 7 ms at fast notes, 8 ms around a 250 ms gap, 18 ms at a 1 s gap; drummers' interval
# variability ~2.5% at 800 ms). f_L scales that up for less experienced players.
from math import erf, sqrt
Phi = lambda x: 0.5 * (1 + erf(x / sqrt(2)))
A, B = 6.8, 0.0167
PLAYERS = {   # level: (sigma factor vs pro, mean offset ms; negative = ahead/rushing)
  'beginner':    (3.8, -25),
  'learning':    (2.6, -15),
  'practice':    (1.8,  -8),
  'performance': (1.3,  -4),
  'studio':      (1.0,  -3),
}
LEVELS = list(PLAYERS)
SCEN = [('60 BPM quarters', 1000), ('90 BPM 8ths', 333.3), ('120 BPM 16ths', 125), ('160 BPM 16ths', 93.75)]
def sigma(level, g): return PLAYERS[level][0] * sqrt(A*A + (B*g)**2)
def p_in(mu, s, lo, hi): return max(0.0, Phi((hi - mu) / s) - Phi((lo - mu) / s))
def expected(w, points, mu, s):
    """w: dict with perfect/good/off/search, each (early_limit, late_limit) in ms (early limit is positive number)."""
    def band(k): e, l = w[k]; return p_in(mu, s, -e, l)
    pP, pG, pO, pS = band('perfect'), band('good'), band('off'), band('search')
    perfect, good, off = pP, pG - pP, pO - pG
    miss = 1 - pO                     # beyond Off (inside search: graded Miss; outside: unmatched -> Miss + an extra)
    score = 100 * perfect + points[1] * good + points[2] * off
    return score, perfect, miss
