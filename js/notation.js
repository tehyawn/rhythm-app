// Exercise setup and the hand-drawn SVG drum notation.
// Classic scripts (not modules) so the app also runs when opened as a local file.
'use strict';
// =====================================================================
// Exercise setup
// =====================================================================
function buildEvents(p){
  const sorted = Object.keys(p.steps).map(Number).sort((a,b) => a - b);
  return sorted.map((step, i) => ({step, voices:p.steps[step], stick: p.sticking ? p.sticking[i] : null}));
}
function setPattern(p){
  pattern = p; events = buildEvents(p);
  const remembered = loadTempos()[p.id]; if (remembered) setTempo(remembered);
  loopA = 0; loopB = p.bars - 1;
  el.matchPads.checked = p.kit;
  el.genBox.hidden = p.id !== 'gen';
  newSession(); renderNotation(); updateStats(); renderProgress();
  el.passLine.textContent = ''; el.offer.hidden = true;
}
function fillPatternSelect(){
  const groups = {};
  PATTERNS.forEach(p => (groups[p.group] ??= []).push(p));
  let html = '';
  for (const [g, list] of Object.entries(groups)) html += `<optgroup label="${g}">` + list.map(p => `<option value="${p.id}">${p.name}</option>`).join('') + '</optgroup>';
  html += '<optgroup label="Generated"><option value="gen">Rhythm generator</option></optgroup>';
  el.patSel.innerHTML = html;
}

// =====================================================================
// Notation (hand-drawn SVG, percussion staff)
// =====================================================================
const SP = 9, HS = SP / 2;     // staff space, half space
function renderNotation(){
  const p = pattern, barsPerRow = p.bars > 2 ? 2 : p.bars, rows = Math.ceil(p.bars / barsPerRow);
  const W = 820, rowH = 128, left = 12, right = 12;
  const barW = (W - left - right) / barsPerRow;
  const barSteps = p.beats * 12;
  layout = {barsPerRow, rowH, left, barW, barSteps, rows, bars:[]};
  let s = '';
  const ink = '#1d232b';
  headMap = new Map();
  for (let b = 0; b < p.bars; b++){
    const r = Math.floor(b / barsPerRow), c = b % barsPerRow;
    const x0 = left + c * barW, yTop = r * rowH + 56;
    const first = c === 0;
    const innerL = x0 + (first ? 44 : 16), innerR = x0 + barW - 14;
    const stepX = st => innerL + (st / barSteps) * (innerR - innerL);
    layout.bars.push({x0, yTop, innerL, innerR, stepX});
    const inLoop = b >= loopA && b <= loopB;
    if (inLoop && !(loopA === 0 && loopB === p.bars - 1)) s += `<rect x="${x0}" y="${yTop - 46}" width="${barW}" height="${rowH - 10}" fill="#56a8f5" fill-opacity=".12"/>`;
    if (!inLoop) s += `<rect x="${x0}" y="${yTop - 46}" width="${barW}" height="${rowH - 10}" fill="#000" fill-opacity=".06"/>`;
    for (let i = 0; i < 5; i++) s += `<line x1="${x0}" x2="${x0 + barW}" y1="${yTop + i*SP}" y2="${yTop + i*SP}" stroke="${ink}" stroke-width="1"/>`;
    s += `<line x1="${x0 + barW}" x2="${x0 + barW}" y1="${yTop}" y2="${yTop + 4*SP}" stroke="${ink}" stroke-width="${b === p.bars - 1 ? 3 : 1.2}"/>`;
    if (first){
      s += `<line x1="${x0}" x2="${x0}" y1="${yTop}" y2="${yTop + 4*SP}" stroke="${ink}" stroke-width="1.2"/>`;
      s += `<rect x="${x0 + 8}" y="${yTop + SP}" width="3" height="${2*SP}" fill="${ink}"/><rect x="${x0 + 14}" y="${yTop + SP}" width="3" height="${2*SP}" fill="${ink}"/>`;
      s += `<text x="${x0 + 30}" y="${yTop + 16}" font-size="19" font-weight="800" text-anchor="middle" fill="${ink}" font-family="Georgia,serif">${p.beats}</text>`;
      s += `<text x="${x0 + 30}" y="${yTop + 34}" font-size="19" font-weight="800" text-anchor="middle" fill="${ink}" font-family="Georgia,serif">4</text>`;
    }
    s += `<text x="${x0 + 4}" y="${yTop - 34}" font-size="11" fill="#7a828c">${b + 1}</text>`;
    // beats
    for (let bt = 0; bt < p.beats; bt++) s += drawBeat(b, bt, stepX, yTop, ink);
    s += `<rect class="barhit" data-bar="${b}" x="${x0}" y="${yTop - 46}" width="${barW}" height="${rowH - 10}" fill="transparent"/>`;
  }
  s += `<g id="extras"></g><line id="playhead" x1="0" x2="0" y1="0" y2="0" stroke="#56a8f5" stroke-width="2" opacity="0"/>`;
  el.notation.setAttribute('viewBox', `0 0 ${W} ${rows * rowH + 8}`);
  el.notation.innerHTML = s;
  el.notation.querySelectorAll('[data-k]').forEach(g => headMap.set(g.dataset.k, g));
  el.loopHint.textContent = (loopA === 0 && loopB === p.bars - 1) ? '' : `Looping bar${loopA === loopB ? ' ' + (loopA + 1) : 's ' + (loopA + 1) + '–' + (loopB + 1)}.`;
}

function headSvg(x, y, isX){
  if (isX) return `<path d="M${x-4} ${y-4}L${x+4} ${y+4}M${x-4} ${y+4}L${x+4} ${y-4}" stroke="currentColor" stroke-width="1.8" fill="none"/>`;
  return `<ellipse cx="${x}" cy="${y}" rx="5.3" ry="3.9" transform="rotate(-20 ${x} ${y})" fill="currentColor"/>`;
}
// shift moves a rest up or down (two-voice kit notation keeps hand rests high and foot rests low)
function restSvg(x, yTop, kind, ink, shift = 0){
  const cy = yTop + 2*SP + shift;
  if (kind === 4) return `<path d="M${x-2} ${cy-13}l6 7l-5 5l6 7c-6-3-9 1-4 6" stroke="${ink}" stroke-width="2.4" fill="none" stroke-linejoin="round"/>`;
  const dot = kind === 3 ? `<circle cx="${x+9}" cy="${cy-3}" r="1.7" fill="${ink}"/>` : '';
  if (kind === 2 || kind === 3) return `<circle cx="${x-2}" cy="${cy-4}" r="2.4" fill="${ink}"/><path d="M${x-2} ${cy-3}q4 1 6-2L${x} ${cy+9}" stroke="${ink}" stroke-width="1.6" fill="none"/>` + dot;
  return `<circle cx="${x-1}" cy="${cy-6}" r="2.2" fill="${ink}"/><circle cx="${x-3}" cy="${cy+1}" r="2.2" fill="${ink}"/><path d="M${x-1} ${cy-5}q4 1 6-2L${x-2} ${cy+13}M${x-3} ${cy+2}q4 1 5-2" stroke="${ink}" stroke-width="1.6" fill="none"/>`;
}
const FOOT = new Set(['K', 'HP']);
// Kit grooves use two voices, as in standard drum notation: hands with stems up, feet (kick, hi-hat pedal) with stems down.
function drawBeat(bar, beat, stepX, yTop, ink){
  const base = bar * pattern.beats * 12 + beat * 12;
  const all = events.map((e, i) => ({...e, i})).filter(e => e.step >= base && e.step < base + 12);
  const twoVoice = pattern.kit && events.some(e => e.voices.some(v => FOOT.has(v)));
  if (!twoVoice) return drawVoice(all, 'up', bar, beat, stepX, yTop, ink, {fullRest:true, restShift:0});
  const split = keep => all.map(e => ({...e, voices: e.voices.filter(keep)})).filter(e => e.voices.length);
  const hands = split(v => !FOOT.has(v)), feet = split(v => FOOT.has(v));
  // Both voices show their rests, including whole-beat quarter rests: hands' rests sit high, feet's low
  return drawVoice(hands, 'up', bar, beat, stepX, yTop, ink, {fullRest:true, restShift:-SP})
       + drawVoice(feet, 'down', bar, beat, stepX, yTop, ink, {fullRest:true, restShift:1.5 * SP});
}
function drawVoice(evs, dir, bar, beat, stepX, yTop, ink, {fullRest, restShift}){
  const base = bar * pattern.beats * 12 + beat * 12;
  const pos = evs.map(e => e.step - base);
  const triplet = pos.some(p => p % 3 !== 0);
  const up = dir === 'up';
  let s = '';
  const y = v => yTop + VOICE[v].pos * HS;
  const noteX = e => stepX(e.step - bar * pattern.beats * 12);
  // Rests and durations
  let durs = [];
  if (!triplet){
    const u = pos.map(p => p / 3);
    const lead = u.length ? u[0] : 4;
    // A whole-beat (quarter) rest is tall, so in two-voice notation it moves further out of the other voice's way
    const qShift = lead === 4 && restShift ? Math.sign(restShift) * 0.9 * SP : 0;
    if (lead > 0 && (lead < 4 || fullRest)) s += restSvg(stepX(beat * 12) + 2, yTop, lead === 4 ? 4 : lead, ink, restShift + qShift);
    durs = u.map((v, i) => (i + 1 < u.length ? u[i + 1] : 4) - v);
  } else {
    const slots = pos.map(p => p / 4);
    for (let k = 0; k < 3; k++) if (!slots.includes(k)) s += restSvg(stepX(beat * 12 + k * 4) + 2, yTop, 2, ink, restShift);
    durs = slots.map(() => 2);
  }
  if (!evs.length) return s;
  // Heads, one group per (event, voice) so each can be coloured. Stems go on the right when up, on the left when down.
  const stemX = evs.map(e => noteX(e) + (up ? 4.8 : -4.8));
  const minY = evs.map(e => Math.min(...e.voices.map(y)));
  const maxY = evs.map(e => Math.max(...e.voices.map(y)));
  const single = k => up ? Math.min(minY[k] - 28, yTop - 12) : Math.max(maxY[k] + 28, yTop + 4 * SP + 12);
  const stemEnd = up ? Math.min(...minY.map(v => v - 28), yTop - 12) : Math.max(...maxY.map(v => v + 28), yTop + 4 * SP + 12);
  evs.forEach((e, k) => {
    const x = noteX(e);
    e.voices.forEach(v => {
      const yy = y(v);
      let ledger = '';
      if (VOICE[v].pos <= -2) ledger = `<line x1="${x-8}" x2="${x+8}" y1="${yTop - SP}" y2="${yTop - SP}" stroke="${ink}" stroke-width="1"/>`;
      s += ledger + `<g data-k="${e.i}|${v}" style="color:${ink}">${headSvg(x, yy, VOICE[v].x)}${durs[k] === 3 ? `<circle cx="${x+9}" cy="${yy - (VOICE[v].pos % 2 === 0 ? HS : 0)}" r="1.8" fill="currentColor"/>` : ''}</g>`;
    });
    const from = up ? maxY[k] - 1 : minY[k] + 1, to = evs.length > 1 ? stemEnd : single(k);
    s += `<line x1="${stemX[k]}" x2="${stemX[k]}" y1="${from}" y2="${to}" stroke="${ink}" stroke-width="1.3"/>`;
    if (e.stick && up) s += `<text x="${x}" y="${yTop + 4*SP + 22}" font-size="12" font-weight="700" text-anchor="middle" fill="#55606d">${e.stick}</text>`;
  });
  // Beams / flags. A beam sits at the stem end; the second (16th) beam sits inside it.
  const beamY = up ? stemEnd : stemEnd - 4.2, secY = up ? stemEnd + 7 : stemEnd - 11.2;
  const tripY = up ? stemEnd - 5 : stemEnd + 14;
  if (evs.length === 1){
    const d = durs[0], end = single(0), x = stemX[0];
    const flag = yy => up ? `<path d="M${x} ${yy}c1 6 9 8 7 17" stroke="${ink}" stroke-width="2" fill="none"/>`
                          : `<path d="M${x} ${yy}c1 -6 9 -8 7 -17" stroke="${ink}" stroke-width="2" fill="none"/>`;
    if (triplet || d === 2 || d === 3) s += flag(end);
    if (!triplet && d === 1) s += flag(end) + flag(up ? end + 6 : end - 6);
    if (triplet) s += `<text x="${x}" y="${up ? end - 6 : end + 14}" font-size="11" font-style="italic" text-anchor="middle" fill="${ink}">3</text>`;
  } else {
    const x1 = stemX[0], x2 = stemX.at(-1);
    s += `<rect x="${x1 - 0.6}" y="${beamY}" width="${x2 - x1 + 1.2}" height="4.2" fill="${ink}"/>`;
    if (!triplet){
      durs.forEach((d, k) => {
        if (d !== 1) return;
        if (k + 1 < durs.length && durs[k + 1] === 1) s += `<rect x="${stemX[k] - 0.6}" y="${secY}" width="${stemX[k+1] - stemX[k] + 1.2}" height="4.2" fill="${ink}"/>`;
        else if (!(k > 0 && durs[k - 1] === 1)){
          const xa = k === durs.length - 1 ? stemX[k] - 9 : stemX[k];
          s += `<rect x="${xa - 0.6}" y="${secY}" width="10.2" height="4.2" fill="${ink}"/>`;
        }
      });
    } else {
      s += `<text x="${(x1 + x2) / 2}" y="${tripY}" font-size="11" font-style="italic" text-anchor="middle" fill="${ink}">3</text>`;
    }
  }
  return s;
}
function paintNote(evIdx, voices, color, dx, opacity){
  voices.forEach(v => {
    const g = headMap.get(evIdx + '|' + v); if (!g) return;
    g.style.color = color; g.style.opacity = opacity;
    g.setAttribute('transform', `translate(${dx.toFixed(1)} 0)`);
  });
}
function dimLoopNotes(){
  if (!T) return;
  T.loopEvents.forEach(le => paintNote(le.ev, events[le.ev].voices, '#1d232b', 0, 0.35));
  const ex = $('extras'); if (ex) ex.innerHTML = '';
}
function resetNotePaint(){ events.forEach((e, i) => paintNote(i, e.voices, '#1d232b', 0, 1)); }
function stepToXY(stepAbs){
  const bar = Math.floor(stepAbs / layout.barSteps), b = layout.bars[bar];
  if (!b) return null;
  return {x: b.stepX(stepAbs - bar * layout.barSteps), yTop: b.yTop};
}
function markExtra(stepAbsFloat){
  const p = stepToXY(stepAbsFloat); const ex = $('extras');
  if (!p || !ex) return;
  ex.insertAdjacentHTML('beforeend', `<path d="M${p.x-4} ${p.yTop-26}l8 8m0 -8l-8 8" stroke="#d64545" stroke-width="2.2"/>`);
}
el.notation.addEventListener('click', e => {
  if (T || R) return;
  const r = e.target.closest('.barhit'); if (!r) return;
  const b = +r.dataset.bar;
  if (e.shiftKey){ loopA = Math.min(loopA, b); loopB = Math.max(loopB, b); }
  else if (loopA === b && loopB === b){ loopA = 0; loopB = pattern.bars - 1; }
  else { loopA = loopB = b; }
  renderNotation();
});

