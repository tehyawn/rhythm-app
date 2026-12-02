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
el.bpmMinus.onclick = e => setTempo(+el.bpmNum.value - (e.shiftKey ? 5 : 1));
el.bpmPlus.onclick = e => setTempo(+el.bpmNum.value + (e.shiftKey ? 5 : 1));
el.startBtn.onclick = () => T ? stop() : start(false);
el.resetBtn.onclick = () => { newSession(); updateStats(); el.passLine.textContent = ''; el.nudge.hidden = true; el.offer.hidden = true; offerDismissedAt = -1; resetNotePaint(); };
el.patSel.onchange = () => {
  const v = el.patSel.value;
  setPattern(v === 'gen' ? (generated || generatePattern()) : PATTERNS.find(p => p.id === v));
  buildLights();
};
el.genBtn.onclick = () => { setPattern(generatePattern()); buildLights(); };
el.modeSel.onchange = () => { drawHist(); el.modeSel.blur(); };
window.addEventListener('keydown', e => {
  const tag = document.activeElement.tagName;
  const typing = tag === 'INPUT' && document.activeElement.type === 'number';
  if (e.code === 'Space' && !e.repeat && !typing){
    e.preventDefault(); if (document.activeElement.blur) document.activeElement.blur();
    T ? stop() : start(false);
  } else if (e.code === 'KeyJ' && !e.repeat && !typing){
    if (ctx) onHit(e.timeStamp, 0, 100);
  }
});
window.addEventListener('resize', () => { drawHist(); });

fillPatternSelect();
setPattern(PATTERNS[0]);
buildLights();
requestAnimationFrame(frame);
