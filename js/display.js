// Live display, stats, histogram, rush/drag needle, animation loop, end-of-session checks.
// Classic scripts (not modules) so the app also runs when opened as a local file.
'use strict';
// =====================================================================
// Display
// =====================================================================
function showBig(label, color, sub, dir){
  el.lastLabel.textContent = label; el.lastLabel.style.color = color || '';
  el.lastMs.textContent = sub || '';
  el.arrowL.style.visibility = dir < 0 ? 'visible' : 'hidden';
  el.arrowR.style.visibility = dir > 0 ? 'visible' : 'hidden';
  el.arrowL.style.color = el.arrowR.style.color = color || '';
}
function buildLights(){
  el.beatLights.innerHTML = '';
  const beats = T ? T.p.beats : pattern.beats;
  for (let i = 0; i < beats; i++){ const d = document.createElement('div'); d.className = 'light' + (i === 0 ? ' accent' : ''); el.beatLights.appendChild(d); }
}
const median = a => { const s = [...a].sort((x,y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m-1] + s[m]) / 2; };
const iqr = a => { const s = [...a].sort((x,y) => x - y), q = f => s[Math.round((s.length - 1) * f)]; return q(.75) - q(.25); };
function stats(arr){
  const n = arr.length; if (!n) return null;
  const mean = arr.reduce((a,h) => a + h.o, 0) / n;
  const sd = Math.sqrt(arr.reduce((a,h) => a + (h.o - mean) ** 2, 0) / n);
  return {n, mean, sd, perfect: arr.filter(h => h.grade === 'Perfect').length / n,
          good: arr.filter(h => h.grade === 'Perfect' || h.grade === 'Good').length / n, vel: arr.reduce((a,h) => a + h.vel, 0) / n};
}
function consistencyWords(sd){ return sd <= 5 ? 'Very consistent' : sd <= 10 ? 'Consistent' : sd <= 20 ? 'A bit loose' : 'Loose'; }
function placementWords(m){ return Math.abs(m) < 3 ? 'right on the beat' : `${Math.abs(m).toFixed(0)} ms ${m < 0 ? 'ahead of' : 'behind'} the beat`; }
function updateStats(){
  const s = stats(session.hits);
  const ps = session.passes;
  el.sScore.textContent = ps.length ? Math.round(ps.reduce((a,p) => a + p.score, 0) / ps.length) : '--';
  if (s){
    const beatMs = session.hits.at(-1).beatMs;
    el.summary.textContent = s.n >= 8 ? `${consistencyWords(s.sd)} (±${s.sd.toFixed(0)} ms), sitting ${placementWords(s.mean)}.` : 'Keep playing…';
    el.sCons.textContent = `±${s.sd.toFixed(1)} ms`;
    el.sCons.title = `${(s.sd / beatMs * 100).toFixed(1)}% of a beat`;
    el.sPlace.textContent = fmt(s.mean);
    el.sPerf.textContent = Math.round(s.perfect * 100) + '%';
    el.sGood.textContent = Math.round(s.good * 100) + '%';
  } else {
    el.summary.textContent = 'Play a few bars to see your summary.';
    ['sCons','sPlace','sPerf','sGood'].forEach(k => el[k].textContent = '--');
  }
  el.sMiss.textContent = `${session.misses} / ${session.extras}`;
  const byPad = {};
  session.hits.forEach(h => (byPad[h.note] ??= []).push(h));
  el.padTable.innerHTML = Object.entries(byPad).sort((a,b) => b[1].length - a[1].length).map(([note, arr]) => {
    const p = stats(arr);
    return `<tr><td>${padName(+note)}</td><td>${p.n}</td><td>${fmt(p.mean)}</td><td>±${p.sd.toFixed(1)} ms</td><td>${Math.round(p.perfect*100)}%</td><td>${Math.round(p.vel)}</td></tr>`;
  }).join('');
  drawHist();
}
function fitCanvas(c){
  // Remember the designed CSS height once: on Retina screens the canvas's own height attribute is
  // scaled up for sharpness, so reading it back would grow the canvas every time it is refitted.
  if (!c.dataset.h) c.dataset.h = c.getAttribute('height');
  const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = +c.dataset.h;
  if (c.width !== Math.round(w * dpr)){ c.width = Math.round(w * dpr); c.height = h * dpr; c.style.height = h + 'px'; }
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return [g, w, h];
}
function typicalWindows(){
  const tempo = +el.bpmNum.value, stepDur = 60 / tempo / 12;
  const steps = events.map(e => e.step), gaps = steps.slice(1).map((s, i) => s - steps[i]);
  const g = (gaps.length ? median(gaps) : 12) * stepDur * 1000;
  return windowsFor({gap:g, first:false, pass:0});
}
function drawHist(){
  const [g, w, h] = fitCanvas(el.histCanvas);
  g.clearRect(0, 0, w, h);
  const range = 60, binW = 2, nb = range * 2 / binW, bins = new Array(nb).fill(0);
  session.hits.forEach(x => { const i = Math.floor((clamp(x.o, -range, range - 0.001) + range) / binW); bins[i]++; });
  const max = Math.max(1, ...bins), bottom = h - 18, X = ms => 10 + (ms + range) / (2 * range) * (w - 20), bw = (w - 20) / nb;
  const tw = typicalWindows();
  g.fillStyle = 'rgba(62,207,142,.08)'; g.fillRect(X(-tw.perfect), 0, X(tw.perfect) - X(-tw.perfect), bottom);
  bins.forEach((c, i) => { const mid = -range + (i + .5) * binW; g.fillStyle = GRADE_COLOR(gradeOf(mid, tw)); const bh = c / max * (bottom - 8); g.fillRect(10 + i * bw + 1, bottom - bh, bw - 2, bh); });
  g.fillStyle = getVar('--muted'); g.font = '11px system-ui'; g.textAlign = 'center';
  [-60,-40,-20,0,20,40,60].forEach(ms => g.fillText(ms === 0 ? '0' : (ms > 0 ? '+' : '') + ms, X(ms), h - 4));
}
let needleVal = 0;
function drawNeedle(){
  const [g, w, h] = fitCanvas(el.needle);
  g.clearRect(0, 0, w, h);
  const cx = w / 2, half = Math.min(w / 2 - 70, 260), y = 26, range = 40;
  let target = 0, alpha = 0.35;
  if (T && !T.isCal){
    const now = nowHeard();
    const recent = session.hits.filter(x => x.t > now - T.beatDur);
    if (recent.length){ target = recent.reduce((a,x) => a + x.og, 0) / recent.length; alpha = 1; }
  }
  needleVal += (target - needleVal) * 0.25;
  g.strokeStyle = '#2b3440'; g.lineWidth = 6; g.lineCap = 'round';
  g.beginPath(); g.moveTo(cx - half, y); g.lineTo(cx + half, y); g.stroke();
  const tw = typicalWindows();
  g.strokeStyle = 'rgba(62,207,142,.55)'; g.beginPath(); g.moveTo(cx - tw.perfect / range * half, y); g.lineTo(cx + tw.perfect / range * half, y); g.stroke();
  g.fillStyle = getVar('--muted'); g.font = '12px system-ui';
  g.textAlign = 'right'; g.fillText('◀ Rushing', cx - half - 8, y + 4);
  g.textAlign = 'left'; g.fillText('Dragging ▶', cx + half + 8, y + 4);
  const x = cx + clamp(needleVal, -range, range) / range * half;
  g.globalAlpha = alpha; g.fillStyle = Math.abs(needleVal) <= tw.perfect ? getVar('--good') : Math.abs(needleVal) <= tw.good ? getVar('--ok') : getVar('--off');
  g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x - 7, y - 24); g.lineTo(x + 7, y - 24); g.closePath(); g.fill();
  g.fillRect(x - 1.5, y - 14, 3, 24); g.globalAlpha = 1;
  g.fillStyle = getVar('--muted'); g.textAlign = 'center'; g.font = '11px system-ui'; g.fillText('last beat', cx, h - 2);
}

// =====================================================================
// Animation frame: lights, playhead, misses, pass changes
// =====================================================================
function frame(){
  if (ctx && T){
    const heardNow = perfToAudio(performance.now());   // beat lights follow the click you hear
    while (visualQueue.length && visualQueue[0].time <= heardNow){
      const v = visualQueue.shift();
      [...el.beatLights.children].forEach((l, i) => l.classList.toggle('on', i === v.inBar));
      if (!T.isCal && v.count) showBig(String(v.count), '', 'Count-in', 0);
      else if (!T.isCal && T.countBeats && v.time >= T.playStart - 0.001 && el.lastLabel.textContent === String(T.countBeats)) showBig('Go', getVar('--good'), '', 0);
    }
    if (!T.isCal){
      const now = nowHeard();
      if (now >= T.playStart){
        const pass = Math.floor((now - T.playStart) / (T.loopSteps * T.stepDur));
        if (pass > T.pass){
          T.pass = pass; ensurePass(pass + 1);
          if (pass > 0){ dimLoopNotes(); repaintCurrentPass(); }
          T.notes = T.notes.filter(n => n.pass >= pass - 2);
          T.donePasses.forEach(p => { if (p < pass - 3) T.donePasses.delete(p); });
        }
        const rel = ((now - T.playStart) / T.stepDur) % T.loopSteps;
        const p = stepToXY(T.loopStartStep + rel), ph = $('playhead');
        if (p && ph){ ph.setAttribute('x1', p.x); ph.setAttribute('x2', p.x); ph.setAttribute('y1', p.yTop - 40); ph.setAttribute('y2', p.yTop + 4 * SP + 26); ph.setAttribute('opacity', .7); }
      }
      for (const n of T.notes) if (!n.resolved && now > n.t + windowsFor(n).search / 1000 + 0.045) resolveMiss(n);
    }
  }
  drawNeedle();
  requestAnimationFrame(frame);
}

// =====================================================================
// End of session: calibration nudge + progress per tempo band
// =====================================================================
function endOfSessionChecks(){
  const s = stats(session.hits);
  el.nudge.hidden = true;
  if (s && s.n >= 30){
    let last = null; try { last = JSON.parse(localStorage.getItem('dtp-lastPlacement')); } catch(e) {}
    if (last != null && Math.abs(s.mean - last) > 10)
      { el.nudge.hidden = false; el.nudge.textContent = `Your average placement moved ${Math.abs(s.mean - last).toFixed(0)} ms since last session (${fmt(last)} → ${fmt(s.mean)}). Did your setup change? If so, re-measure latency.`; }
    try { localStorage.setItem('dtp-lastPlacement', JSON.stringify(s.mean)); } catch(e) {}
  }
  if (session.passes.length){
    const score = Math.round(session.passes.reduce((a,p) => a + p.score, 0) / session.passes.length);
    const prog = loadProgress(), band = bandOf(+el.bpmNum.value);
    const rec = ((prog[pattern.id] ??= {})[band] ??= {best:0, sessions:0});
    rec.best = Math.max(rec.best, score); rec.sessions++;
    try { localStorage.setItem('dtp-progress', JSON.stringify(prog)); } catch(e) {}
    renderProgress();
  }
}
const bandOf = bpm => { const lo = Math.floor(bpm / 20) * 20; return `${lo}–${lo + 19} BPM`; };
function loadProgress(){ try { return JSON.parse(localStorage.getItem('dtp-progress')) || {}; } catch(e){ return {}; } }
function renderProgress(){
  const rec = loadProgress()[pattern.id] || {};
  const rows = Object.entries(rec).sort((a,b) => parseInt(a[0]) - parseInt(b[0]));
  el.progTable.innerHTML = rows.length ? rows.map(([b, r]) => `<tr><td>${b}</td><td>${r.best}</td><td>${r.sessions}</td></tr>`).join('')
    : `<tr><td colspan="3" style="color:var(--muted)">No finished sessions yet for this exercise.</td></tr>`;
}

