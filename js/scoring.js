// Grading windows, the transport (metronome + loop) and hit scoring.
// Classic scripts (not modules) so the app also runs when opened as a local file.
'use strict';
// =====================================================================
// Grading windows: scale with the gap around each note
// =====================================================================
function windowsFor(n){
  const g = n.gap;
  let m = MODES[el.modeSel.value].mult;
  if (n.first && n.pass > 0) m = Math.max(m, 1.5);          // loop restart grace
  const absMin = (el.modeSel.value === 'studio' ? 4 : 5) + btFloor;
  const search = Math.min(0.45 * g, 150);
  const perfect = Math.max(clamp(0.08 * g, 5, 15) * m, absMin);
  const good = Math.max(clamp(0.20 * g, 12, 35) * m, perfect + 3, 8 + btFloor);
  let off = Math.min(Math.max(clamp(0.35 * g, 20, 60) * m, good + 3), search);
  if (el.modeSel.value === 'beginner') off = search;     // beginners: any hit near the right note counts, at worst as Off
  return {perfect, good, off, search};
}
function gradeOf(ms, w){
  const a = Math.abs(ms);
  return a <= w.perfect ? 'Perfect' : a <= w.good ? 'Good' : a <= w.off ? 'Off' : 'Miss';
}

// =====================================================================
// Transport
// =====================================================================
let schedTimer = null;
const visualQueue = [];
function measuring(){ return !!(M && (M.rec || M.listening || M.padListening)); }
function start(isCal, opts = {}){
  if (measuring()) return;
  ensureAudio();
  if (T) stop();
  if (G) endGame();
  if (R) endReplay();
  if (cardOpen()) closeCard();
  const p = isCal ? makePattern('cal','','Calibration',4,4,{S:'x---x---x---x---'}) : pattern;
  const evs = isCal ? buildEvents(p) : events;
  const tempo = +el.bpmNum.value;
  const beatDur = 60 / tempo, stepDur = beatDur / 12, barSteps = p.beats * 12;
  const a = isCal ? 0 : loopA, b = isCal ? 0 : loopB;
  const loopStartStep = a * barSteps, loopSteps = (b - a + 1) * barSteps;
  const loopEvents = evs.map((e, i) => ({ev:i, rel:e.step - loopStartStep, voices:e.voices})).filter(le => le.rel >= 0 && le.rel < loopSteps);
  const rels = [...new Set(loopEvents.map(le => le.rel))].sort((x,y) => x - y);
  loopEvents.forEach(le => {
    const i = rels.indexOf(le.rel);
    let gs = loopSteps;
    if (rels.length > 1){
      const prev = i > 0 ? rels[i-1] : rels.at(-1) - loopSteps, next = i < rels.length - 1 ? rels[i+1] : rels[0] + loopSteps;
      gs = Math.min(le.rel - prev, next - le.rel);
    }
    le.gap = gs * stepDur * 1000;
    le.first = le.rel === rels[0];
  });
  const counted = opts.playStart != null;              // the player counted themselves in on the pad
  const countBeats = counted ? 0 : (el.countIn.checked || isCal) ? p.beats : 0;
  const countStart = counted ? opts.playStart : ctx.currentTime + 0.15;
  const subStep = evs.some(e => e.step % 3 !== 0) ? 4 : 6;
  T = {p, isCal, tempo, beatDur, stepDur, barSteps, loopStartStep, loopSteps, loopEvents, countStart,
       playStart: countStart + countBeats * beatDur, countBeats, k:0, subStep, pass:-1, notes:[], soft:null, calHits:[], donePasses:new Set(), extrasByPass:{}};
  T.take = isCal ? null : newTake(p, tempo);
  if (!isCal) rememberTempo(p.id, tempo);
  ensurePass(0); ensurePass(1);
  visualQueue.length = 0;
  needleReset();
  scheduler(); schedTimer = setInterval(scheduler, 25);
  buildLights();
  setRunningUI(true);
  if (!isCal){ resetNotePaint(); if (counted) showBig('Go', getVar('--good'), 'Counted in from your strikes', 0); else showBig(countBeats ? 'Count-in' : 'Go', '', 'Listen for the click…'); }
}
function stop(){
  if (!T) return;
  clearInterval(schedTimer);
  if (T.soft) clearTimeout(T.soft.timer);
  const wasCal = T.isCal, take = T.take;
  T = null;
  setRunningUI(false);
  [...el.beatLights.children].forEach(l => l.classList.remove('on'));
  const ph = $('playhead'); if (ph) ph.setAttribute('opacity', 0);
  if (!wasCal){ endOfSessionChecks(take); if (take && take.passes.length) finishTake(take); }
}
function setRunningUI(on){
  el.startBtn.textContent = on ? 'Stop' : 'Start';
  el.startBtn.className = on ? 'stop' : 'primary';
  [el.bpm, el.bpmNum, el.patSel, el.genBtn, el.calBtn, el.measureBtn, el.padMeasureBtn, el.matchPads].forEach(x => x.disabled = on || ((x === el.calBtn || x === el.measureBtn || x === el.padMeasureBtn) && !midiReady));
}
function scheduler(){
  if (!T) return;
  const ahead = 0.12;
  while (T.countStart + T.k * T.stepDur < ctx.currentTime + ahead){
    const k = T.k, t = T.countStart + k * T.stepDur;
    if (k % 12 === 0){
      const beatIdx = k / 12, inBar = beatIdx % T.p.beats;
      click(t, inBar === 0 ? 'accent' : 'beat');
      visualQueue.push({time:t, inBar, count: beatIdx < T.countBeats ? beatIdx + 1 : 0});
    } else if (el.subClick.checked && k % T.subStep === 0 && !T.isCal) click(t, 'sub');
    T.k++;
  }
}
function ensurePass(p){
  if (T.notes.some(n => n.pass === p)) return;
  const matchPads = el.matchPads.checked && !T.isCal;
  T.loopEvents.forEach(le => {
    const voices = matchPads ? le.voices : ['A'];
    voices.forEach(v => T.notes.push({pass:p, ev:le.ev, rel:le.rel, voice:v, t: T.playStart + (p * T.loopSteps + le.rel) * T.stepDur, gap:le.gap, first:le.first, resolved:false}));
  });
}
function nowHeard(){ return perfToAudio(performance.now()) - totalLatency() / 1000; }

// =====================================================================
// Hits
// =====================================================================
function onHit(perfMs, note, vel){
  if (M && M.step === 2 && M.listening){ measureHit(perfMs); return; }
  if (M && M.padListening){ padHit(perfMs); return; }
  if (G){ gameHit(perfMs); return; }
  if (!T){ if (tapActive()) tapHit(perfMs); return; }
  const heard = perfToAudio(perfMs);
  if (T.isCal){ calHit(heard); return; }
  if (note === 44 && !events.some(e => e.voices.includes('HP'))) return;  // ignore hi-hat pedal chicks
  const t = heard - totalLatency() / 1000;
  if (t < T.playStart - T.beatDur * 0.25) return;                         // count-in
  const voice = el.matchPads.checked ? (NOTE_TO_VOICE[note] || '?') : 'A';
  if (T.take && T.take.hits.length < 4000) T.take.hits.push({t: +(t - T.playStart).toFixed(4), note, vel});
  // A soft hit just ahead of a note may be a flam/grace note: wait 40 ms for the main stroke.
  const cand = findCandidate(t, voice);
  if (T.soft && T.soft.note === cand && vel >= 40){ clearTimeout(T.soft.timer); T.soft = null; }
  if (vel < 40 && cand && (t - cand.t) * 1000 <= -8 && !T.soft){
    const args = [t, note, vel, voice];
    T.soft = {note:cand, timer:setTimeout(() => { if (!T || !T.soft) return; T.soft = null; applyHit(...args); }, 40)};
    return;
  }
  applyHit(t, note, vel, voice);
}
function findCandidate(t, voice){
  let best = null, bestD = Infinity;
  for (const n of T.notes){
    if (n.resolved || (n.voice !== voice)) continue;
    const d = Math.abs(t - n.t) * 1000;
    if (d <= windowsFor(n).search && d < bestD){ best = n; bestD = d; }
  }
  return best;
}
function applyHit(t, note, vel, voice){
  if (!T) return;
  const n = findCandidate(t, voice);
  if (!n){
    // a second pad hit together with a matched note (kit chord in single-surface mode) or a double trigger: ignore
    if (T.notes.some(m => m.resolved && m.hitT != null && Math.abs(m.hitT - t) < 0.03)) return;
    session.extras++;
    const ep = Math.floor((t - T.playStart) / (T.loopSteps * T.stepDur));
    T.extrasByPass[ep] = (T.extrasByPass[ep] || 0) + 1;
    const stepAbs = T.loopStartStep + (((t - T.playStart) / T.stepDur) % T.loopSteps + T.loopSteps) % T.loopSteps;
    markExtra(stepAbs);
    showBig('Extra', getVar('--bad'), 'No note here', 0);
    el.lastPad.textContent = `${padName(note)} · velocity ${vel}`;
    updateStats();
    return;
  }
  const o = (t - n.t) * 1000;
  const fb = session.feelBuf;
  const feelMean = fb.length >= 4 ? fb.reduce((a,b) => a + b, 0) / fb.length : 0;
  const og = el.feel.checked ? o - feelMean : o;
  const w = windowsFor(n);
  const grade = gradeOf(og, w);
  Object.assign(n, {resolved:true, hitT:t, o, og, grade, vel, midi:note});
  fb.push(o); if (fb.length > 16) fb.shift();
  session.hits.push({t, o, og, grade, note, vel, gap:n.gap, beatMs:T.beatDur * 1000});
  const color = GRADE_COLOR(grade);
  paintResult(n, color, clamp(og / n.gap * 40, -14, 14));
  needleHit(og / w.off, grade);
  showBig(grade, color, `${fmt(o)} · ${Math.abs(o) < 0.5 ? 'dead on' : o < 0 ? 'early' : 'late'}${el.feel.checked ? ` (${fmt(og)} vs your average)` : ''}`, grade === 'Perfect' ? 0 : Math.sign(og));
  el.lastPad.textContent = `${padName(note)} · velocity ${vel} · Perfect window ±${w.perfect.toFixed(1)} ms`;
  checkPass(n.pass);
  updateStats();
}
function resolveMiss(n){
  n.resolved = true; n.grade = 'Miss'; n.missed = true;
  paintResult(n, getVar('--bad'), 0);
  needleMiss();
  checkPass(n.pass);
}
// Colour a note on the staff, but only for the pass being shown: a late result from the
// previous pass must not paint over notes the player hasn't reached yet in this pass.
function paintResult(n, color, dx){
  n.paint = {color, dx};
  if (n.pass < T.pass) return;
  paintNote(n.ev, n.voice === 'A' ? events[n.ev].voices : [n.voice], color, dx, 1);
}
// After dimming for a new pass, restore notes of this pass that were already played early.
function repaintCurrentPass(){
  for (const n of T.notes) if (n.pass === T.pass && n.paint) paintNote(n.ev, n.voice === 'A' ? events[n.ev].voices : [n.voice], n.paint.color, n.paint.dx, 1);
}
function checkPass(p){
  if (T.donePasses.has(p)) return;
  const ns = T.notes.filter(n => n.pass === p);
  if (!ns.length || ns.some(n => !n.resolved)) return;
  T.donePasses.add(p);
  if (!ns.some(n => !n.missed)) return;                 // didn't play this pass: don't count its misses
  session.misses += ns.filter(n => n.missed).length;
  const pts = ns.reduce((a, n) => a + POINTS[n.grade], 0) / ns.length;
  const extras = T.extrasByPass[p] || 0;
  const score = Math.round(clamp(pts - (EXTRA_PENALTY[el.modeSel.value] ?? 5) * extras, 0, 100));
  const perfect = ns.filter(n => n.grade === 'Perfect').length / ns.length;
  let worst = ns.find(n => n.missed) || [...ns].sort((a,b) => Math.abs(b.og) - Math.abs(a.og))[0];
  const where = spotName(T.loopStartStep + worst.rel);
  const what = worst.missed ? 'missed it' : worst.grade === 'Perfect' ? 'every note Perfect' : (worst.og < 0 ? `you rush it (${fmt(worst.o)})` : `you drag it (${fmt(worst.o)})`);
  const mode = el.modeSel.value;          // difficulty can change mid-take (e.g. accepting the step-up offer)
  session.passes.push({score, perfect, mode});
  if (T.take) T.take.passes.push({score, perfect: +perfect.toFixed(3), extras, mode,
    notes: ns.map(n => ({ev:n.ev, rel:n.rel, voice:n.voice, grade:n.grade, gap:+n.gap.toFixed(1),
      o: n.missed ? null : +n.o.toFixed(1), og: n.missed ? null : +n.og.toFixed(1), vel: n.vel ?? null}))});
  const c = score >= 85 ? '--good' : score >= 65 ? '--ok' : score >= 40 ? '--off' : '--bad';
  el.passLine.innerHTML = `Pass ${session.passes.length}: <b style="color:var(${c})">${score}/100</b> · ${Math.round(perfect * 100)}% Perfect · ` +
    (worst.grade === 'Perfect' && !worst.missed ? 'every note Perfect!' : `Weakest spot: <b>${where}</b>, ${what}.`);
  maybeOffer();
}
function spotName(stepAbs){
  const bar = Math.floor(stepAbs / (T.p.beats * 12)), inBar = stepAbs % (T.p.beats * 12);
  const beat = Math.floor(inBar / 12), sub = inBar % 12;
  const names = {0:'', 3:' e', 6:' &', 9:' a', 4:' trip', 8:' let'};
  return `bar ${bar + 1}, beat ${beat + 1}${names[sub] ?? ''}`;
}
function maybeOffer(){
  const ps = session.passes;
  if (ps.length < 3 || ps.length - offerDismissedAt < 3) return;
  if (!ps.slice(-3).every(p => p.perfect >= 0.9)) return;
  const i = MODE_ORDER.indexOf(el.modeSel.value);
  el.offerText.textContent = '3 passes in a row at 90%+ Perfect. Ready for more?';
  el.offerMode.hidden = i >= MODE_ORDER.length - 1;
  if (i < MODE_ORDER.length - 1) el.offerMode.textContent = 'Switch to ' + MODES[MODE_ORDER[i + 1]].label;
  el.offer.hidden = false;
}
el.offerMode.onclick = () => { const i = MODE_ORDER.indexOf(el.modeSel.value); el.modeSel.value = MODE_ORDER[Math.min(i + 1, MODE_ORDER.length - 1)]; el.offer.hidden = true; offerDismissedAt = session.passes.length; };
el.offerTempo.onclick = () => { el.offer.hidden = true; offerDismissedAt = session.passes.length; const run = !!T; if (run) stop(); setTempo(+el.bpmNum.value + 5); if (run) start(false); };
el.offerNo.onclick = () => { el.offer.hidden = true; offerDismissedAt = session.passes.length; };

// Calibration by playing (quarter notes, raw offsets)
const CAL_WARMUP = 4, CAL_TOTAL = 24;
function calHit(heard){
  if (heard < T.playStart - T.beatDur / 2) return;
  const k = Math.round((heard - T.playStart) / T.beatDur);
  const raw = (heard - (T.playStart + k * T.beatDur)) * 1000;
  T.calHits.push(raw);
  const n = T.calHits.length;
  showBig(`${n} / ${CAL_TOTAL}`, '', n <= CAL_WARMUP ? "Warming up (these don't count)" : `Calibrating · this hit ${fmt(raw)}`, 0);
  if (n < CAL_TOTAL) return;
  const used = T.calHits.slice(CAL_WARMUP);
  const med = median(used), spread = iqr(used);
  if (spread > 20){
    showBig('Try again', getVar('--off'), `Hits too spread out (${spread.toFixed(0)} ms): offset not changed`, 0);
    el.calMsg.textContent = 'Your hits varied too much to trust. Try a slower tempo, or use Measure latency instead.';
  } else {
    setLatency(Math.round(med) - listenMs());   // the listening offset is added back on top
    const verdict = spread <= 10 ? 'Solid' : 'OK';
    showBig('Calibrated', getVar('--good'), `Offset set to ${Math.round(med)} ms · ${verdict}`, 0);
    el.calMsg.textContent = `${verdict}: offset ${Math.round(med)} ms. Includes your own habit of playing ahead or behind the click.`;
  }
  stop();
}

