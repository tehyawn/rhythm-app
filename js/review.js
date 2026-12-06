// Review: record every take, summary card after Stop, pass heatmap, replay, "Practise this".
// Classic scripts (not modules) so the app also runs when opened as a local file.
'use strict';
const TAKES_KEY = 'dtp-takes', KEEP_UNSTARRED = 10, KEEP_STARRED = 50;
// Bump when grading rules change, so old takes can later be re-scored with the current rules.
const SCORING_VERSION = 4;   // 4: difficulty levels recalibrated (spread model, per-level points)

// =====================================================================
// Recording and storage
// =====================================================================
function newTake(p, tempo){
  return {
    id: Date.now(), date: new Date().toISOString(),
    patternId: p.id, patternName: p.name,
    // A copy of the exercise, so the take still makes sense if the exercise is edited later
    pattern: {beats:p.beats, bars:p.bars, steps:p.steps, kit:p.kit, sticking:p.sticking},
    scoringVersion: SCORING_VERSION,
    beats: p.beats, tempo, mode: el.modeSel.value, matchPads: el.matchPads.checked,
    latency: totalLatency(), listen: el.listenSel.value, loopA, loopB,
    passes: [], hits: [], starred: false,
  };
}
function loadTakes(){ try { return JSON.parse(localStorage.getItem(TAKES_KEY)) || []; } catch(e){ return []; } }
function storeTakes(list){
  // Keep every starred take (up to 50) and the 10 newest others
  let unstarred = 0;
  list = list.filter(t => t.starred || ++unstarred <= KEEP_UNSTARRED);
  let starred = 0;
  list = list.filter(t => !t.starred || ++starred <= KEEP_STARRED);
  for (;;){
    try { localStorage.setItem(TAKES_KEY, JSON.stringify(list)); return; }
    catch(e){   // storage full: drop the oldest unstarred take, then hit lists
      const i = list.map(t => !t.starred).lastIndexOf(true);
      if (i >= 0){ list.splice(i, 1); continue; }
      if (list.some(t => t.hits.length)){ list.forEach(t => t.hits = []); continue; }
      return;
    }
  }
}
function finishTake(take){
  const list = loadTakes(); list.unshift(take); storeTakes(list);
  renderTakes(); openCard(take.id);
}
function updateTake(id, fn){ const list = loadTakes(), t = list.find(x => x.id === id); if (t){ fn(t); storeTakes(list); } renderTakes(); return t; }

// =====================================================================
// Analysis
// =====================================================================
function spotFor(beats, stepAbs){
  const barSteps = beats * 12, bar = Math.floor(stepAbs / barSteps), inBar = stepAbs % barSteps;
  const beat = Math.floor(inBar / 12), sub = inBar % 12;
  const names = {0:'', 3:' e', 6:' &', 9:' a', 4:' trip', 8:' let'};
  return {bar, label:`bar ${bar + 1}, beat ${beat + 1}${names[sub] ?? ''}`, short:`${beat + 1}${(names[sub] ?? '').trim()}`};
}
function analyseTake(take){
  const loopStart = take.loopA * take.beats * 12;
  const cols = take.passes[0].notes.map((n, i) => ({i, rel:n.rel, voice:n.voice, spot: spotFor(take.beats, loopStart + n.rel), grades:[], ogs:[], misses:0}));
  take.passes.forEach(p => p.notes.forEach((n, i) => { const c = cols[i]; if (!c) return; c.grades.push(n.grade); if (n.og == null) c.misses++; else c.ogs.push(n.og); }));
  const avg = a => a.length ? a.reduce((x, v) => x + v, 0) / a.length : 0;
  cols.forEach(c => {
    c.points = avg(c.grades.map(g => POINTS[g]));
    c.meanOg = avg(c.ogs); c.meanAbs = avg(c.ogs.map(Math.abs));
    c.missRate = c.misses / c.grades.length;
  });
  const weak = [...cols].sort((a, b) => a.points - b.points || b.meanAbs - a.meanAbs)[0];
  const all = take.passes.flatMap(p => p.notes).filter(n => n.o != null);
  const mean = avg(all.map(n => n.o)), sd = Math.sqrt(avg(all.map(n => (n.o - mean) ** 2)));
  const scores = take.passes.map(p => p.score), score = Math.round(avg(scores));
  const third = Math.max(1, Math.floor(scores.length / 3));
  const early = avg(scores.slice(0, third)), late = avg(scores.slice(-third));
  // One plain-language coaching line, most useful first
  const mode = take.passes.at(-1).mode || take.mode;
  const tc = curveFor(take.pattern || PATTERNS.find(x => x.id === take.patternId) || pattern, take.loopA, take.loopB, mode, false);
  let coach;
  const voiceName = weak.voice !== 'A' && VOICE[weak.voice] ? ` on the ${VOICE[weak.voice].name.toLowerCase()}` : '';
  if (weak.missRate >= 0.3) coach = `You miss ${weak.spot.label}${voiceName} ${Math.round(weak.missRate * 100)}% of the time. Loop just that spot until it's automatic.`;
  else if (Math.abs(weak.meanOg) >= 8 && weak.points < 85) coach = `You ${weak.meanOg < 0 ? 'rush' : 'drag'} ${weak.spot.label}${voiceName} by about ${Math.abs(weak.meanOg).toFixed(0)} ms on average.`;
  else if (all.length >= 8 && Math.abs(mean) >= 6) coach = `Overall you sit about ${Math.abs(mean).toFixed(0)} ms ${mean < 0 ? 'ahead of' : 'behind'} the click. Try to land right with it.`;
  else if (scores.length >= 6 && early - late >= 10) coach = `Your score dropped from ${early.toFixed(0)} to ${late.toFixed(0)} in later passes. Take short breaks, or practise shorter loops.`;
  else if (sd > 10) coach = `Your timing is centred but loose (±${sd.toFixed(0)} ms). ` + (take.tempo < tc.lo
      ? `Slow tempos are hard to keep even: try it with the subdivisions clicking, or a little faster (easiest: ${rangeText(tc)}).`
      : 'Work on evenness at a slightly slower tempo.');
  else if (score >= 85){
    const steps = stepUpOptions(take.tempo, tc).map(o => o.dir > 0 ? `${o.bpm} BPM` : `${o.bpm} BPM (slower is harder here)`);
    if (MODE_ORDER.indexOf(mode) < MODE_ORDER.length - 1) steps.push('a stricter difficulty');
    coach = steps.length ? `Solid take. Ready for a step up: ${steps.length > 1 ? steps.slice(0, -1).join(', ') + ' or ' + steps.at(-1) : steps[0]}.` : 'Solid take.';
  }
  else coach = 'Steady progress. Keep looping until most notes are Perfect.';
  return {cols, weak, mean, sd, n: all.length, score, coach};
}

// =====================================================================
// Summary card
// =====================================================================
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let cardTakeId = null;
function openCard(id){
  const take = loadTakes().find(t => t.id === id); if (!take) return;
  cardTakeId = id;
  const A = analyseTake(take);
  const col = A.score >= 85 ? '--good' : A.score >= 65 ? '--ok' : A.score >= 40 ? '--off' : '--bad';
  const when = new Date(take.date).toLocaleString([], {dateStyle:'medium', timeStyle:'short'});
  const loopTxt = take.loopA === take.loopB ? `bar ${take.loopA + 1}` : `bars ${take.loopA + 1}–${take.loopB + 1}`;
  const words = A.n >= 4 ? `${consistencyWords(A.sd)} (±${A.sd.toFixed(0)} ms), sitting ${placementWords(A.mean)}.` : 'Too few hits for a timing summary.';
  // Heatmap: one row per pass, one column per note
  const head = A.cols.map(c => `<th class="${c === A.weak ? 'weak' : ''}" title="${esc(c.spot.label)}">${esc(c.spot.short)}</th>`).join('');
  const rows = take.passes.map((p, r) => `<tr><td class="lab">${r > 0 && (p.mode || take.mode) !== (take.passes[r - 1].mode || take.mode) ? modeLabel(p.mode) + ' · ' : ''}Pass ${r + 1}</td>` + p.notes.map((n, i) =>
    `<td class="c${A.cols[i] === A.weak ? ' weak' : ''}" style="background:${GRADE_COLOR(n.grade)}" title="${esc(A.cols[i].spot.label)}: ${n.grade}${n.o != null ? ' (' + fmt(n.o) + ')' : ''}"></td>`).join('') + `<td class="sc">${p.score}</td></tr>`).join('');
  el.card.innerHTML = `
    <div class="card-head">
      <div><h3 id="cardTitle">${esc(take.patternName)} · ${take.tempo} BPM</h3>
        <div class="muted">${when} · ${modesText(take.passes, take.mode)}${take.feel ? ' · Feel mode' : ''} · ${take.passes.length} pass${take.passes.length === 1 ? '' : 'es'} · ${loopTxt}</div></div>
      <button class="xbtn" id="cardX" aria-label="Close">×</button>
    </div>
    <div class="card-score"><div class="big" style="color:var(${col})">${A.score}</div><div><div style="font-size:17px;font-weight:600">${esc(words)}</div>
      <div class="muted">Weakest spot: <b>${esc(A.weak.spot.label)}</b>${A.weak.voice !== 'A' && VOICE[A.weak.voice] ? ' (' + VOICE[A.weak.voice].name + ')' : ''}</div></div></div>
    <div class="coach">${esc(A.coach)}</div>
    <h4>Pass by pass</h4>
    <div class="heat"><table><thead><tr><th></th>${head}<th></th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="note">Each square is one note in one pass: <span style="color:var(--good)">Perfect</span> · <span style="color:var(--ok)">Good</span> · <span style="color:var(--off)">Off</span> · <span style="color:var(--bad)">Miss</span>. The outlined column is your weakest spot.</p>
    <div class="btns">
      <button class="primary" id="cardPractise">Practise this: ${esc(A.weak.spot.label.split(',')[0])} at ${Math.max(30, Math.round(take.tempo * 0.85))} BPM</button>
      <button id="cardReplay">Replay</button>
      <button id="cardKeep">${take.starred ? '★ Kept' : '☆ Keep this take'}</button>
      <button id="cardClose">Close</button>
    </div>`;
  el.cardWrap.hidden = false;
  $('cardX').onclick = $('cardClose').onclick = closeCard;
  $('cardPractise').onclick = () => practiseThis(take, A.weak);
  $('cardReplay').onclick = () => { closeCard(); startReplay(take.id); };
  $('cardKeep').onclick = () => { const t = updateTake(take.id, t => t.starred = !t.starred); $('cardKeep').textContent = t && t.starred ? '★ Kept' : '☆ Keep this take'; };
  $('cardPractise').focus();
}
function closeCard(){ el.cardWrap.hidden = true; cardTakeId = null; }
function cardOpen(){ return !el.cardWrap.hidden; }
el.cardWrap.addEventListener('click', e => { if (e.target === el.cardWrap) closeCard(); });

// Make sure the take's exercise (including a generated rhythm) is the one on screen
function showTakePattern(take){
  // Use the built-in exercise if it hasn't changed since the take; otherwise the take's own copy
  const live = PATTERNS.find(x => x.id === take.patternId);
  const unchanged = live && (!take.pattern || JSON.stringify(live.steps) === JSON.stringify(take.pattern.steps));
  let p = unchanged ? live
    : take.pattern ? {id: take.patternId, group: live ? live.group : 'Generated', name: take.patternName, ...take.pattern}
    : null;
  if (!p) return false;
  if (p.id === 'gen') generated = p;
  const same = pattern.id === p.id && pattern.beats === p.beats && JSON.stringify(pattern.steps) === JSON.stringify(p.steps);
  if (!same){ setPattern(p); el.patSel.value = p.id; buildLights(); }
  return true;
}
function practiseThis(take, weak){
  if (T) stop();
  if (!showTakePattern(take)) return;
  loopA = loopB = weak.spot.bar;
  const tempo = Math.max(30, Math.round(take.tempo * 0.85));
  setTempo(tempo); el.modeSel.value = take.passes.at(-1).mode || take.mode;   // practise at the difficulty you finished on
  renderNotation(); closeCard();
  showBig('Ready', getVar('--good'), `Looping bar ${weak.spot.bar + 1} at ${tempo} BPM · press Space`, 0);
}

// =====================================================================
// Replay: the notation fills in pass by pass, as it was played
// =====================================================================
let R = null;
function startReplay(id){
  const take = loadTakes().find(t => t.id === id);
  if (!take || !take.passes.length) return;
  if (T) stop();
  if (R) endReplay();            // only one replay at a time: silence the one already playing
  if (!showTakePattern(take)) return;
  loopA = take.loopA; loopB = take.loopB; renderNotation(); resetNotePaint();
  const stepDur = 60 / take.tempo / 12, loopSteps = (take.loopB - take.loopA + 1) * take.beats * 12, loopDur = loopSteps * stepDur;
  // Sound: every recorded hit (extras included) through the Playback fader, plus the click through the Click fader.
  // Both go through one extra gain so stopping the replay silences anything already scheduled.
  ensureAudio();
  const end = take.passes.length * loopDur, lead = Math.max(0, -Math.min(0, ...take.hits.map(h => h.t)));
  const base = ctx.currentTime + 0.3 + lead;
  const stopper = ctx.createGain(), clickStop = ctx.createGain();
  stopper.connect(playbackBus); clickStop.connect(clickBus);      // each keeps its own fader
  for (const h of take.hits) if (h.t < end + 0.2) drumSound(base + h.t, h.note, h.vel, stopper);
  const beat = 60 / take.tempo;
  for (let i = 0; i * beat < end - 1e-6; i++) click(base + i * beat, i % take.beats === 0 ? 'accent' : 'beat', clickStop);
  R = {take, base, stepDur, loopSteps, loopDur, loopStartStep: take.loopA * take.beats * 12, pass:-1, shown:new Set(), stopper, clickStop};
  el.passLine.textContent = `Replaying your take from ${new Date(take.date).toLocaleTimeString([], {timeStyle:'short'})}. Press Space or Esc to stop.`;
  el.startBtn.textContent = 'Stop replay'; el.startBtn.className = 'stop';
}
function endReplay(msg){
  if (!R) return;
  for (const g of [R.stopper, R.clickStop]){ g.gain.setTargetAtTime(0, ctx.currentTime, 0.01); setTimeout(() => g.disconnect(), 200); }
  R = null;
  const ph = $('playhead'); if (ph) ph.setAttribute('opacity', 0);
  el.startBtn.textContent = 'Start'; el.startBtn.className = 'primary';
  if (msg) el.passLine.textContent = msg;
}
function replayFrame(){
  // Follow the audio clock so the notation stays in step with what you hear
  const tau = perfToAudio(performance.now()) - R.base;
  if (tau < 0) return;
  const pass = Math.floor(tau / R.loopDur);
  if (pass >= R.take.passes.length){ if (tau > R.take.passes.length * R.loopDur + 1.2) endReplay(`Replay finished: ${R.take.passes.length} passes.`); return; }
  if (pass !== R.pass){
    R.pass = pass; R.shown.clear();
    events.forEach((e, i) => paintNote(i, e.voices, '#1d232b', 0, 0.35));
    const p = R.take.passes[pass];
    el.passLine.textContent = `Replay · pass ${pass + 1} of ${R.take.passes.length}: ${p.score}/100 · ${Math.round(p.perfect * 100)}% Perfect`;
  }
  const relNow = (tau - pass * R.loopDur) / R.stepDur;
  R.take.passes[pass].notes.forEach((n, i) => {
    if (R.shown.has(i) || n.rel > relNow) return;
    R.shown.add(i);
    const voices = n.voice === 'A' ? (events[n.ev]?.voices ?? []) : [n.voice];
    paintNote(n.ev, voices, GRADE_COLOR(n.grade), n.og == null ? 0 : clamp(n.og / n.gap * 40, -14, 14), 1);
    showBig(n.grade, GRADE_COLOR(n.grade), n.o == null ? 'missed' : `${fmt(n.o)} · ${Math.abs(n.o) < 0.5 ? 'dead on' : n.o < 0 ? 'early' : 'late'}`, n.grade === 'Perfect' || n.og == null ? 0 : Math.sign(n.og));
  });
  const xy = stepToXY(R.loopStartStep + relNow), ph = $('playhead');
  if (xy && ph){ ph.setAttribute('x1', xy.x); ph.setAttribute('x2', xy.x); ph.setAttribute('y1', xy.yTop - 40); ph.setAttribute('y2', xy.yTop + 4 * SP + 26); ph.setAttribute('opacity', .7); }
}

// =====================================================================
// Recent takes list
// =====================================================================
function renderTakes(){
  const list = loadTakes();
  if (!list.length){ el.takesTable.innerHTML = `<tr><td colspan="7" style="color:var(--muted)">Takes are recorded automatically when you stop.</td></tr>`; return; }
  el.takesTable.innerHTML = list.map(t => {
    const score = Math.round(t.passes.reduce((a, p) => a + p.score, 0) / t.passes.length);
    const when = new Date(t.date).toLocaleString([], {month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'});
    return `<tr><td>${when}</td><td>${esc(t.patternName)}</td><td>${t.tempo}</td><td>${modesText(t.passes, t.mode)}</td><td>${score}</td>
      <td><button class="star${t.starred ? ' on' : ''}" data-star="${t.id}" title="Keep this take">${t.starred ? '★' : '☆'}</button></td>
      <td style="white-space:nowrap"><button data-open="${t.id}">Review</button> <button data-replay="${t.id}">Replay</button> <button data-del="${t.id}">Delete</button></td></tr>`;
  }).join('');
}
el.takesTable.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.open) openCard(+b.dataset.open);
  else if (b.dataset.replay) startReplay(+b.dataset.replay);
  else if (b.dataset.star) updateTake(+b.dataset.star, t => t.starred = !t.starred);
  else if (b.dataset.del){ storeTakes(loadTakes().filter(t => t.id !== +b.dataset.del)); renderTakes(); }
});
