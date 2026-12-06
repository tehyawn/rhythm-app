// Difficulty across tempo ("par"): the score a typical player at the chosen difficulty would expect on an
// exercise at a given tempo. Slower isn't always easier: notes far apart drift more, and each level's
// windows stop widening at its cap (a flam against the click is audible at any tempo). Faster is hard for
// busy rhythms, as the busiest hand nears its speed limit. Same model as calibration/progression.py.
// Classic scripts (not modules) so the app also runs when opened as a local file.
'use strict';
// Reference players: timing spread relative to a professional, average placement (ms, negative = early),
// and sustainable strokes per second for one hand (an assumption, to be tuned with real players).
const REF_PLAYERS = {
  beginner:    {f:3.8, mu:-25, hand:3.5},
  learning:    {f:2.6, mu:-15, hand:4.5},
  practice:    {f:1.8, mu:-8,  hand:5.5},
  performance: {f:1.3, mu:-4,  hand:6.5},
  studio:      {f:1.0, mu:-3,  hand:7.5},
};
const DRIFT = 0.006;                  // extra spread per ms since the last click, for a professional (assumed)
const TEMPO_MIN = 30, TEMPO_MAX = 300;
const HOME_TARGET = 90;               // start inside the easy range, as near this as possible
const LIMB = {H:'rh', R:'rh', C:'rh', S:'lh', T1:'lh', T2:'lh', T3:'lh', K:'rf', HP:'lf'};

function erf(x){   // Abramowitz & Stegun 7.1.26
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
}
const Phi = x => 0.5 * (1 + erf(x / Math.SQRT2));

// The looped part of an exercise: each onset's gap to its nearer neighbour (steps, wrapping round the loop),
// and how many strokes the busiest limb plays per loop.
function exerciseShape(p, a = 0, b = p.bars - 1){
  const barSteps = p.beats * 12, start = a * barSteps, len = (b - a + 1) * barSteps;
  const all = Object.keys(p.steps).map(Number).sort((x, y) => x - y);
  const rels = all.filter(s => s >= start && s < start + len).map(s => s - start);
  const notes = rels.map((r, i) => {
    let gap = len;
    if (rels.length > 1){
      const prev = i > 0 ? rels[i - 1] : rels.at(-1) - len, next = i < rels.length - 1 ? rels[i + 1] : rels[0] + len;
      gap = Math.min(r - prev, next - r);
    }
    return {rel:r, gap};
  });
  let busiest;
  if (p.kit){
    const c = {};
    rels.forEach(r => p.steps[r + start].forEach(v => { const l = LIMB[v] || 'lh'; c[l] = (c[l] || 0) + 1; }));
    busiest = Math.max(0, ...Object.values(c));
  } else if (p.sticking){
    const c = {R:0, L:0};
    all.forEach((s, i) => { if (s >= start && s < start + len){ const k = p.sticking[i % p.sticking.length]; if (c[k] != null) c[k]++; } });
    busiest = Math.max(c.R, c.L);
  } else busiest = rels.length / 2;          // a single surface: assume the hands alternate
  return {notes, len, busiest, sub: all.some(s => s % 3 !== 0) ? 4 : 6};
}

function parAt(shape, bpm, mode, sub){
  if (!shape.notes.length) return 0;
  const P = REF_PLAYERS[mode] || REF_PLAYERS.practice, L = MODES[mode] || MODES.practice;
  const stepMs = 60000 / bpm / 12, click = sub ? shape.sub : 12;
  const rate = shape.busiest / (shape.len * stepMs / 1000);
  const hand = 1 + (rate / P.hand) ** 6;     // spread grows as the busiest hand nears its limit
  let total = 0;
  for (const n of shape.notes){
    const gap = n.gap * stepMs, since = n.rel % click;
    const e = since === 0 ? Math.min(gap, click * stepMs) : gap;   // a sub-click gives on-beat notes a nearer anchor
    const tau = since * stepMs;                                    // notes between clicks drift a little
    const sig = P.f * Math.sqrt(SPREAD_FLOOR ** 2 + (SPREAD_SLOPE * e) ** 2 + (DRIFT * tau) ** 2) * hand;
    const w = windowsFor({gap, first:false, pass:0}, mode);
    const band = (early, late) => Math.max(0, Phi((late - P.mu) / sig) - Phi((-early - P.mu) / sig));
    const pP = band(w.perfectE, w.perfect), pG = band(w.goodE, w.good), pO = band(w.offE, w.off);
    total += 100 * pP + L.points[1] * (pG - pP) + L.points[2] * (pO - pG);
  }
  return total / shape.notes.length;
}

// Par at every whole tempo, the easy range (within 2 points of the best) and a musical starting tempo.
const curveCache = new WeakMap();
function curveFor(p, a, b, mode, sub){
  let m = curveCache.get(p); if (!m) curveCache.set(p, m = new Map());
  const key = `${a}|${b}|${mode}|${sub}|${btFloor}`;
  if (m.has(key)) return m.get(key);
  const shape = exerciseShape(p, a, b), pts = [];
  for (let t = TEMPO_MIN; t <= TEMPO_MAX; t++) pts.push(parAt(shape, t, mode, sub));
  const best = Math.max(...pts);
  let lo = TEMPO_MIN, hi = TEMPO_MAX;
  const ok = pts.map((v, i) => v >= best - 2 ? i + TEMPO_MIN : null).filter(v => v != null);
  if (ok.length){ lo = ok[0]; hi = ok.at(-1); }
  const c = {shape, best, lo, hi, home: clamp(HOME_TARGET, lo, hi),
             par: t => pts[clamp(Math.round(t), TEMPO_MIN, TEMPO_MAX) - TEMPO_MIN], pts};
  m.set(key, c);
  return c;
}
const currentCurve = () => curveFor(pattern, loopA, loopB, el.modeSel.value, el.subClick.checked);
// Would clicking the subdivisions help? Only on slow beats with notes a beat or more apart.
// The easy range in words
const rangeText = c => c.hi >= TEMPO_MAX - 60 ? `${c.lo} BPM and up` : c.lo <= TEMPO_MIN + 5 ? `up to ${c.hi} BPM` : `${c.lo}–${c.hi} BPM`;
const subHelps = (c, t) => !el.subClick.checked && 60000 / t >= 650 && c.shape.notes.some(n => n.gap >= 12);

// =====================================================================
// Tempo steps
// =====================================================================
// Steps are a share of the tempo: 5% inside the easy range, 3% at or past an edge.
function pctStep(t, pct, dir){
  const v = Math.round(t * (1 + dir * pct));
  return clamp(v === t ? t + dir : v, TEMPO_MIN, TEMPO_MAX);
}
// Steps up in difficulty, easiest jump first. Faster counts unless it makes the exercise easier;
// slower counts only where it is genuinely harder (slow control).
function stepUpOptions(t, c){
  return [+1, -1].map(dir => {
    const atEdge = dir > 0 ? t >= c.hi - 2 : t <= c.lo + 2;
    const bpm = pctStep(t, atEdge ? 0.03 : 0.05, dir);
    return {dir, bpm, drop: c.par(t) - c.par(bpm)};
  }).filter(o => o.bpm !== t && (o.dir > 0 ? o.drop > -0.5 : o.drop >= 0.5))
    .sort((x, y) => Math.round(x.drop) - Math.round(y.drop) || y.dir - x.dir);
}
// Easing off moves toward the easy range: faster when below it, slower when above it (5% steps until par
// is 5 points better or the range is reached, at least 10%). Inside it, 10% slower.
function easeOffTempo(t, c){
  if (t >= c.lo && t <= c.hi) return {dir:-1, bpm: pctStep(t, 0.10, -1)};
  const dir = t < c.lo ? +1 : -1, p0 = c.par(t);
  let bpm = t;
  for (let i = 0; i < 40; i++){
    bpm = pctStep(bpm, 0.05, dir);
    const reached = dir > 0 ? bpm >= c.lo : bpm <= c.hi;
    if (reached){ bpm = dir > 0 ? Math.min(bpm, c.lo) : Math.max(bpm, c.hi); break; }
    if (c.par(bpm) >= p0 + 5 && Math.abs(bpm - t) >= t * 0.1) break;
  }
  return {dir, bpm};
}

// =====================================================================
// Tempo guide: a strip under the slider (green = easiest for this exercise) and a one-line hint
// =====================================================================
function updateTempoGuide(){
  if (!pattern || !el.tempoHint) return;
  const c = currentCurve(), t = +el.bpmNum.value, lvl = MODES[el.modeSel.value].label;
  const stops = [];
  for (let v = TEMPO_MIN; v <= TEMPO_MAX; v += 5){
    const d = c.best - c.par(v);
    const col = d <= 2 ? 'var(--good)' : d <= 8 ? 'var(--ok)' : d <= 16 ? 'var(--off)' : 'var(--bad)';
    stops.push(`${col} ${((v - TEMPO_MIN) / (TEMPO_MAX - TEMPO_MIN) * 100).toFixed(1)}%`);
  }
  el.tempoStrip.style.background = `linear-gradient(90deg, ${stops.join(', ')})`;
  const par = Math.round(c.par(t)), best = Math.round(c.best);
  let txt = `Easiest at ${lvl}: ${rangeText(c)}.`;
  if (t < c.lo - 2) txt = `Slower isn't easier here: notes this far apart are harder to place. A typical ${lvl} score is about ${par} at this tempo, against ${best} at ${c.home} BPM.` + (subHelps(c, t) ? ' Clicking the subdivisions helps.' : '');
  else if (t > c.hi + 2) txt = `Faster than the easiest range (${rangeText(c)}). A typical ${lvl} score is about ${par} at this tempo.`;
  el.tempoHint.textContent = txt;
}
