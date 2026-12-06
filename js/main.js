// Controls and start-up. Loaded last.
// Classic scripts (not modules) so the app also runs when opened as a local file.
'use strict';
// =====================================================================
// Controls
// =====================================================================
function setTempo(v){
  v = clamp(Math.round(+v || 90), 30, 300);
  el.bpm.value = v; el.bpmNum.value = v;
  drawHist();
}
el.bpm.oninput = () => setTempo(el.bpm.value);
el.bpmNum.onchange = () => setTempo(el.bpmNum.value);
el.bpmNum.onkeydown = e => { if (e.key === 'Enter'){ setTempo(el.bpmNum.value); el.bpmNum.blur(); } };
el.startBtn.onclick = () => R ? endReplay('Replay stopped.') : T ? stop() : start(false);
el.resetBtn.onclick = () => { newSession(); updateStats(); el.passLine.textContent = ''; el.nudge.hidden = true; el.offer.hidden = true; offerDismissedAt = -1; resetNotePaint(); };
el.patSel.onchange = () => {
  const v = el.patSel.value;
  setPattern(v === 'gen' ? (generated || generatePattern()) : PATTERNS.find(p => p.id === v));
  buildLights();
};
el.genBtn.onclick = () => { setPattern(generatePattern()); buildLights(); };
el.modeSel.onchange = () => { drawHist(); el.modeSel.blur(); try { localStorage.setItem('dtp-mode', el.modeSel.value); } catch(e) {} };
try { const m = localStorage.getItem('dtp-mode'); if (m && MODES[m]) el.modeSel.value = m; } catch(e) {}
window.addEventListener('keydown', e => {
  const tag = document.activeElement.tagName;
  const typing = tag === 'INPUT' && document.activeElement.type === 'number';
  if (e.code === 'Space' && !e.repeat && !typing){
    e.preventDefault(); if (document.activeElement.blur) document.activeElement.blur();
    if (R) endReplay('Replay stopped.');
    else if (G){ endGame(); el.gameBox.hidden = true; showBig('Ready', '', 'Press Start or Space', 0); }
    else T ? stop() : start(false);          // start() also closes the summary card
  } else if (e.code === 'Escape'){
    if (cardOpen()) closeCard();
    else if (R) endReplay('Replay stopped.');
    else if (G){ endGame(); el.gameBox.hidden = true; showBig('Ready', '', 'Press Start or Space', 0); }
  } else if (e.code === 'KeyJ' && !e.repeat && !typing){
    if (ctx) onHit(e.timeStamp, 0, 100);
  }
});
window.addEventListener('resize', () => { drawHist(); });

fillPatternSelect();
setPattern(PATTERNS[0]);
buildLights();
renderTakes();
requestAnimationFrame(frame);
