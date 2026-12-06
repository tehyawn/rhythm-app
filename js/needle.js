// Adaptive rush/drag needle.
// Classic scripts (not modules) so the app also runs when opened as a local file.
'use strict';
// Each hit is measured as a fraction of its own note's Off window (−1 = about to be Off early,
// +1 = about to be Off late), so the dial means the same thing at every tempo and note value.
// The needle is a weighted average of recent hits whose memory is counted in hits, not time.
const ND = {disp:0, ewma:0, has:false, lastHitPerf:-1e9, ticks:[], recent:[], missAt:-1e9, alpha:0.35, zone:0, lastFrame:performance.now()};

function needleMemory(){
  if (!T || !T.loopEvents.length) return 4;
  const notesPerBeat = new Set(T.loopEvents.map(l => l.rel)).size / (T.loopSteps / 12);
  return clamp(Math.round(1.5 * notesPerBeat), 3, 8);
}
function needleFadeMs(){ return Math.max(2 * (T ? T.beatDur : 0.5) * 1000, 1500); }
function needleHit(norm, grade){
  const now = performance.now(), N = needleMemory(), a = 2 / (N + 1);
  if (!ND.has || now - ND.lastHitPerf > needleFadeMs()){ ND.ewma = norm; ND.recent = []; }   // fresh start after a pause
  else ND.ewma += a * (norm - ND.ewma);
  ND.has = true; ND.lastHitPerf = now;
  ND.recent.push(norm); if (ND.recent.length > N) ND.recent.shift();
  ND.ticks.push({x:norm, grade, at:now}); if (ND.ticks.length > 8) ND.ticks.shift();
}
function needleMiss(){ if (performance.now() - ND.lastHitPerf < needleFadeMs()) ND.missAt = performance.now(); }
function needleReset(){ ND.has = false; ND.ticks = []; ND.recent = []; ND.ewma = 0; }

function drawNeedle(){
  const [g, w, h] = fitCanvas(el.needle);
  g.clearRect(0, 0, w, h);
  const now = performance.now(), dt = Math.min(0.1, (now - ND.lastFrame) / 1000); ND.lastFrame = now;
  const cx = w / 2, half = Math.max(60, Math.min(w / 2 - 92, 260)), y = 28;
  // Zones per side: Beginner and Learning are a little wider on the early side
  const tw = typicalWindows(), pfR = tw.perfect / tw.off, gfR = tw.good / tw.off, pfL = tw.perfectE / tw.offE, gfL = tw.goodE / tw.offE;
  const X = v => cx + clamp(v, -1.12, 1.12) * half;

  // Zones: Off (orange) to the edges, Good (yellow), Perfect (green) in the middle
  const zone = (a, b, color, alpha) => { g.globalAlpha = alpha; g.fillStyle = getVar(color); g.fillRect(X(a), y - 4, X(b) - X(a), 8); };
  zone(-1, 1, '--off', 0.28); zone(-gfL, gfR, '--ok', 0.32); zone(-pfL, pfR, '--good', 0.5);
  g.globalAlpha = 1;
  g.fillStyle = getVar('--muted'); g.fillRect(cx - 0.5, y - 7, 1, 14);

  // Target, fade and time-based easing (same speed on 60 Hz and 120 Hz screens)
  const fresh = ND.has && T && !T.isCal && now - ND.lastHitPerf < needleFadeMs();
  const target = fresh ? clamp(ND.ewma, -1.12, 1.12) : 0;
  ND.disp += (target - ND.disp) * (1 - Math.exp(-dt / 0.08));
  ND.alpha += ((fresh ? 1 : 0.35) - ND.alpha) * (1 - Math.exp(-dt / 0.25));

  // Spread band: ±1 standard deviation of recent hits
  if (fresh && ND.recent.length >= 4){
    const m = ND.recent.reduce((a, v) => a + v, 0) / ND.recent.length;
    const sd = Math.sqrt(ND.recent.reduce((a, v) => a + (v - m) ** 2, 0) / ND.recent.length);
    g.globalAlpha = 0.16 * ND.alpha; g.fillStyle = getVar('--ink');
    g.fillRect(X(ND.disp - sd), y - 15, X(ND.disp + sd) - X(ND.disp - sd), 30);
    g.globalAlpha = 1;
  }

  // Hit ticks, fading over about 2 s
  for (const t of ND.ticks){
    const age = (now - t.at) / 2000;
    if (age >= 1) continue;
    g.globalAlpha = (1 - age) * 0.95; g.fillStyle = GRADE_COLOR(t.grade);
    g.fillRect(X(t.x) - 1.25, y - 17, 2.5, 10);
  }
  g.globalAlpha = 1;

  // Needle colour with hysteresis, so it doesn't flicker at zone edges
  const pf = ND.disp < 0 ? pfL : pfR, gf = ND.disp < 0 ? gfL : gfR;
  const bounds = [pf, gf, Infinity], a = Math.abs(ND.disp), margin = 0.05;
  let z = a <= pf ? 0 : a <= gf ? 1 : 2;
  if (z > ND.zone && a < bounds[ND.zone] + margin) z = ND.zone;
  if (z < ND.zone && a > bounds[z] - margin) z = ND.zone;
  ND.zone = z;
  const nx = X(ND.disp);
  g.globalAlpha = ND.alpha; g.fillStyle = getVar(['--good', '--ok', '--off'][z]);
  g.beginPath(); g.moveTo(nx, y - 6); g.lineTo(nx - 7, y - 17); g.lineTo(nx + 7, y - 17); g.closePath(); g.fill();
  g.fillRect(nx - 1.5, y - 6, 3, 18);
  if (Math.abs(ND.disp) > 1){   // pinned beyond the scale
    const s = Math.sign(ND.disp), ex = X(s * 1.12) + s * 6;
    g.beginPath(); g.moveTo(ex, y - 5); g.lineTo(ex + s * 6, y); g.lineTo(ex, y + 5); g.closePath(); g.fill();
  }
  g.globalAlpha = 1;

  // Labels: the edges are the Off limit for the typical note at this tempo
  g.fillStyle = getVar('--muted'); g.font = '12px system-ui';
  g.textAlign = 'right'; g.fillText('◀ Rushing', cx - half - 12, y + 4);
  g.textAlign = 'left'; g.fillText('Dragging ▶', cx + half + 12, y + 4);
  g.font = '11px system-ui'; g.textAlign = 'center';
  g.fillText('−' + tw.offE.toFixed(0) + ' ms', X(-1), y + 22);
  g.fillText('+' + tw.off.toFixed(0) + ' ms', X(1), y + 22);
  g.fillText(fresh ? `last ${needleMemory()} hits` : 'waiting for hits', cx, y + 22);

  // A missed note flashes a red × under the centre
  if (now - ND.missAt < 600){
    g.strokeStyle = getVar('--bad'); g.lineWidth = 2.2; g.beginPath();
    g.moveTo(cx - 5, y + 28); g.lineTo(cx + 5, y + 38); g.moveTo(cx + 5, y + 28); g.lineTo(cx - 5, y + 38); g.stroke();
  }
}
