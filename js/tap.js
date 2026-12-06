// Tap tempo, count-off, and the two timing games (tempo memory, drift check).
// Classic scripts (not modules) so the app also runs when opened as a local file.
'use strict';
// All strike times are latency-corrected, on the same "when you hear it" clock as scoring.
function strikeTime(perfMs){ return perfToAudio(perfMs) - totalLatency() / 1000; }
const dots = (n, need) => '●'.repeat(Math.min(n, need)) + '○'.repeat(Math.max(0, need - n));
function flashLight(){
  const l = el.beatLights.children[0]; if (!l) return;
  l.classList.add('on'); setTimeout(() => l.classList.remove('on'), 110);
}
// Strikes closer than 0.1 s are one strike; a pause over 2 s starts over. Returns false for ignored strikes.
function addStrike(list, t){
  const last = list.at(-1);
  if (last != null && t - last < 0.1) return false;
  if (last != null && t - last > 2) list.length = 0;
  list.push(t);
  return true;
}
const intervals = list => list.slice(1).map((x, i) => x - list[i]);

// =====================================================================
// Tap tempo and count-off
// =====================================================================
const TAP = {strikes:[], lastBpm:null};
function tapActive(){ return !T && !G && !R && el.tapSel.value !== 'off' && !measuring(); }
function tapPrompt(){
  TAP.strikes = []; el.tapScale.hidden = true;
  const m = el.tapSel.value;
  if (m === 'off') showBig('Ready', '', 'Press Start or Space', 0);
  else if (m === 'set') showBig('Tap', '', 'Strike any pad at the tempo you want', 0);
  else showBig('Count me in…', '', `Strike ${m === 'count2' ? '2' : pattern.beats} times on the beat: ${dots(0, m === 'count2' ? 2 : pattern.beats)}`, 0);
}
el.tapSel.onchange = () => { el.tapSel.blur(); if (!T) tapPrompt(); };

function tapHit(perfMs){
  ensureAudio();
  if (!addStrike(TAP.strikes, strikeTime(perfMs))) return;
  if (TAP.strikes.length > 12) TAP.strikes.shift();
  flashLight();
  const mode = el.tapSel.value, need = mode === 'countbar' ? pattern.beats : 2, n = TAP.strikes.length;
  if (n < 2){
    showBig('Tap…', '', mode === 'set' ? 'Keep striking at your tempo' : `Count me in: ${dots(n, need)}`, 0);
    return;
  }
  // The median interval resists one rushed or late strike
  const ivs = intervals(TAP.strikes), med = median(ivs);
  const bpm = clamp(Math.round(60 / med), 30, 300);
  const spread = Math.max(...ivs.map(v => Math.abs(v - med) / med));
  const steady = ivs.length < 2 || spread <= 0.10;
  if (mode === 'set'){
    setTempo(bpm); rememberTempo(pattern.id, bpm); TAP.lastBpm = bpm;
    el.tapScale.hidden = false;
    showBig(`${bpm} BPM`, getVar(steady ? '--good' : '--ok'), steady ? `Steady over ${n} strikes · keep striking to refine, or press Space` : 'Uneven: keep going', 0);
    return;
  }
  // Count-off: wait for the full count, and for steadiness (accept after 4 extra strikes regardless)
  const ready = n >= need && (steady || n >= need + 4);
  showBig(`${bpm} BPM`, '', `Count me in: ${dots(n, need)}${!steady && n >= 3 ? ' · uneven, keep going' : ''}`, 0);
  if (!ready) return;
  setTempo(bpm); rememberTempo(pattern.id, bpm);
  // The exercise starts where the next strike would fall, at the rounded tempo
  const beat = 60 / bpm;
  let playStart = TAP.strikes.at(-1) + beat;
  while (playStart < ctx.currentTime + 0.03) playStart += beat;   // very fast tempos: start one beat later
  TAP.strikes = [];
  start(false, {playStart});
}
el.tapHalf.onclick = () => { const v = clamp(Math.round(+el.bpmNum.value / 2), 30, 300); setTempo(v); rememberTempo(pattern.id, v); showBig(`${v} BPM`, getVar('--good'), 'Halved', 0); };
el.tapDouble.onclick = () => { const v = clamp(Math.round(+el.bpmNum.value * 2), 30, 300); setTempo(v); rememberTempo(pattern.id, v); showBig(`${v} BPM`, getVar('--good'), 'Doubled', 0); };

// =====================================================================
// Games
// =====================================================================
let G = null;
function showGame(html, buttons = [], chart = false){
  el.gameBox.hidden = false; el.gameText.innerHTML = html;
  el.gameCanvas.hidden = !chart;
  el.gameBtns.innerHTML = '';
  buttons.forEach(([label, fn, primary]) => { const b = document.createElement('button'); b.textContent = label; b.className = 'small' + (primary ? ' primary' : ''); b.onclick = fn; el.gameBtns.appendChild(b); });
}
function endGame(){ G = null; }
function gameTarget(){ const v = clamp(Math.round(+el.gameTarget.value || +el.bpmNum.value), 30, 300); el.gameTarget.value = v; return v; }
function gameHit(perfMs){
  if (G.kind === 'mem') memHit(strikeTime(perfMs));
  else if (G.kind === 'drift') driftHit(strikeTime(perfMs));
}
const cancelBtn = ['Cancel', () => { endGame(); el.gameBox.hidden = true; showBig('Ready', '', 'Press Start or Space', 0); }];

// ---- Tempo memory: strike the target tempo 8 times, no click ----
const MEM_STRIKES = 8;
function startMemory(){
  if (T) stop(); if (R) endReplay();
  ensureAudio();
  const target = gameTarget();
  G = {kind:'mem', target, strikes:[]};
  showGame(`<b>Tempo memory: ${target} BPM</b><br>Strike any pad ${MEM_STRIKES} times at ${target} BPM from memory. There's no click. A pause of more than 2 seconds starts over.`, [cancelBtn]);
  showBig(`0 / ${MEM_STRIKES}`, '', `Strike ${target} BPM from memory`, 0);
}
function memHit(t){
  if (!addStrike(G.strikes, t)) return;
  flashLight();
  const n = G.strikes.length;
  showBig(`${n} / ${MEM_STRIKES}`, '', `Strike ${G.target} BPM from memory`, 0);
  if (n < MEM_STRIKES) return;
  const ivs = intervals(G.strikes), med = median(ivs), mean = ivs.reduce((a, v) => a + v, 0) / ivs.length;
  const bpm = 60 / med, diff = bpm - G.target, pct = diff / G.target * 100;
  const cv = Math.sqrt(ivs.reduce((a, v) => a + (v - mean) ** 2, 0) / ivs.length) / mean * 100;
  const verdict = Math.abs(pct) <= 2 ? 'Spot on' : Math.abs(pct) <= 5 ? 'Close' : diff > 0 ? 'Too fast' : 'Too slow';
  const color = Math.abs(pct) <= 2 ? '--good' : Math.abs(pct) <= 5 ? '--ok' : '--off';
  const target = G.target; G = null;
  showBig(`${bpm.toFixed(0)} BPM`, getVar(color), `${verdict}: target ${target}`, 0);
  showGame(`<b style="color:var(${color})">${verdict}.</b> You struck <b>${bpm.toFixed(1)} BPM</b> against a target of ${target}: ` +
    `${diff >= 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)} BPM (${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}%).<br>` +
    `Steadiness: your strikes varied by ${cv.toFixed(1)}% ${cv <= 3 ? '(very steady)' : cv <= 6 ? '(steady)' : '(uneven)'}.`,
    [['Again', startMemory, true], ['Hear the target', () => hearTempo(target)], ['Close', () => { el.gameBox.hidden = true; }]]);
}
function hearTempo(bpm){
  ensureAudio();
  const t0 = ctx.currentTime + 0.1, beat = 60 / bpm;
  for (let i = 0; i < 4; i++) click(t0 + i * beat, i === 0 ? 'accent' : 'beat');
}

// ---- Drift check: quarter notes; the click stops after 2 bars, keep going for 8 ----
const DRIFT_WITH_CLICK = 2, DRIFT_SILENT = 8;
function startDrift(){
  if (T) stop(); if (R) endReplay();
  ensureAudio();
  const bpm = gameTarget(), beats = pattern.beats, beat = 60 / bpm;
  const t0 = ctx.currentTime + 0.2, clickBeats = beats * (1 + DRIFT_WITH_CLICK);   // count-in bar + 2 bars with the click
  for (let i = 0; i < clickBeats; i++) click(t0 + i * beat, i % beats === 0 ? 'accent' : 'beat');
  G = {kind:'drift', bpm, beats, beat, t0, silentStart: t0 + clickBeats * beat, silentEnd: t0 + (clickBeats + DRIFT_SILENT * beats) * beat, strikes:[], done:false};
  showGame(`<b>Drift check at ${bpm} BPM</b><br>Play quarter notes on any pad. After a one-bar count-in you get ${DRIFT_WITH_CLICK} bars with the click, then it stops: keep going for ${DRIFT_SILENT} bars at the same tempo.`, [cancelBtn]);
  showBig('Count-in', '', 'Quarter notes, with the click for now', 0);
}
function driftHit(t){
  if (t < G.t0 + G.beats * G.beat - G.beat / 2) return;    // ignore the count-in bar
  if (addStrike(G.strikes, t)) flashLight();
}
function driftFrame(){
  if (!G || G.kind !== 'drift' || G.done) return;
  const now = perfToAudio(performance.now()) - totalLatency() / 1000;
  if (now < G.silentStart){
    const bar = Math.floor((now - G.t0) / (G.beats * G.beat));
    if (bar >= 1) showBig(`Bar ${bar} of ${DRIFT_WITH_CLICK}`, '', 'With the click: settle into the tempo', 0);
    return;
  }
  const silentBar = Math.min(DRIFT_SILENT, Math.floor((now - G.silentStart) / (G.beats * G.beat)) + 1);
  showBig('Click off', getVar('--accent'), `Keep going · bar ${silentBar} of ${DRIFT_SILENT} (by the original tempo)`, 0);
  const last = G.strikes.at(-1) ?? G.silentStart;
  if (now > G.silentEnd + G.beat || now - last > 3) finishDrift();
}
function finishDrift(){
  G.done = true;
  const beat = G.beat;
  const s = G.strikes.filter(t => t >= G.silentStart - beat / 2);
  // Beat-to-beat tempo; skip doubled or dropped beats
  const ivs = intervals(s).filter(v => v > beat * 0.6 && v < beat * 1.5);
  const g = G; G = null;
  if (ivs.length < 8){
    showGame(`<b>Not enough beats to judge.</b> I heard ${ivs.length} steady quarter notes after the click stopped; at least 8 are needed. Keep playing quarter notes until the end.`, [['Try again', startDrift, true], ['Close', () => { el.gameBox.hidden = true; }]]);
    showBig('Try again', getVar('--off'), 'Not enough beats after the click stopped', 0);
    return;
  }
  const tempos = ivs.map(v => 60 / v), k = Math.min(4, Math.floor(tempos.length / 2));
  const avg = a => a.reduce((x, v) => x + v, 0) / a.length;
  const startT = avg(tempos.slice(0, k)), endT = avg(tempos.slice(-k)), change = endT - startT, pct = change / g.bpm * 100;
  const overall = avg(tempos), vsTarget = (overall - g.bpm) / g.bpm * 100;
  const verdict = Math.abs(pct) <= 1.5 ? 'Rock steady' : Math.abs(pct) <= 4 ? (change > 0 ? 'Slight push' : 'Slight drag') : (change > 0 ? 'You sped up' : 'You slowed down');
  const color = Math.abs(pct) <= 1.5 ? '--good' : Math.abs(pct) <= 4 ? '--ok' : '--off';
  showBig(verdict, getVar(color), `${startT.toFixed(0)} → ${endT.toFixed(0)} BPM without the click`, Math.abs(pct) <= 1.5 ? 0 : -Math.sign(change));
  showGame(`<b style="color:var(${color})">${verdict}.</b> Without the click you started at <b>${startT.toFixed(1)}</b> and ended at <b>${endT.toFixed(1)} BPM</b>: ` +
    `${change >= 0 ? '+' : '−'}${Math.abs(change).toFixed(1)} BPM (${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}%) over ${tempos.length} beats. ` +
    `On average you were ${Math.abs(vsTarget) < 0.5 ? 'right on' : `${Math.abs(vsTarget).toFixed(1)}% ${vsTarget > 0 ? 'above' : 'below'}`} the target of ${g.bpm}.`,
    [['Again', startDrift, true], ['Close', () => { el.gameBox.hidden = true; }]], true);
  drawDriftChart(tempos, g.bpm);
}
function drawDriftChart(tempos, target){
  const [g, w, h] = fitCanvas(el.gameCanvas);
  g.clearRect(0, 0, w, h);
  const lo = Math.min(target * 0.94, ...tempos), hi = Math.max(target * 1.06, ...tempos);
  const L = 34, R = 8, Tp = 8, B = 18;
  const X = i => L + i / Math.max(1, tempos.length - 1) * (w - L - R), Y = v => Tp + (hi - v) / (hi - lo) * (h - Tp - B);
  g.strokeStyle = getVar('--muted'); g.setLineDash([4, 4]); g.lineWidth = 1;
  g.beginPath(); g.moveTo(L, Y(target)); g.lineTo(w - R, Y(target)); g.stroke(); g.setLineDash([]);
  g.fillStyle = getVar('--muted'); g.font = '10px system-ui'; g.textAlign = 'right';
  g.fillText(String(target), L - 4, Y(target) + 3);
  if (Y(target) - (Tp + 8) > 12) g.fillText(hi.toFixed(0), L - 4, Tp + 8);      // skip labels that would overlap
  if ((h - B) - Y(target) > 12) g.fillText(lo.toFixed(0), L - 4, h - B);
  g.textAlign = 'center'; g.fillText('beats after the click stopped →', (L + w - R) / 2, h - 4);
  g.strokeStyle = getVar('--accent'); g.lineWidth = 2; g.beginPath();
  tempos.forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))); g.stroke();
}
el.memBtn.onclick = startMemory;
el.driftBtn.onclick = startDrift;
