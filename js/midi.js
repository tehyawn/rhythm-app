// Web MIDI input.
// Classic scripts (not modules) so the app also runs when opened as a local file.
'use strict';
// =====================================================================
// MIDI
// =====================================================================
function onMIDIMessage(e){
  const sel = el.inputSel.value;
  if (sel && e.currentTarget.id !== sel) return;
  const [status, note, vel] = e.data;
  if ((status & 0xF0) === 0x90 && vel > 0) onHit(e.timeStamp, note, vel);
}
function refreshInputs(){
  const cur = el.inputSel.value;
  el.inputSel.innerHTML = '<option value="">All inputs</option>';
  midi.inputs.forEach(inp => { const o = document.createElement('option'); o.value = inp.id; o.textContent = inp.name; el.inputSel.appendChild(o); inp.onmidimessage = onMIDIMessage; });
  el.inputSel.value = [...el.inputSel.options].some(o => o.value === cur) ? cur : '';
  const names = [...midi.inputs.values()].map(i => i.name);
  el.midiStatus.textContent = names.length ? names.join(', ') : 'no devices found';
  checkBluetooth();
}
function checkBluetooth(){
  if (!midi) return;
  const sel = el.inputSel.value;
  const names = [...midi.inputs.values()].filter(i => !sel || i.id === sel).map(i => i.name || '');
  const bt = names.some(n => /bluetooth|\bble\b|widi|wireless/i.test(n));
  btFloor = bt ? 5 : 0; el.btNote.hidden = !bt;
}
el.inputSel.onchange = checkBluetooth;
el.connectBtn.onclick = async () => {
  ensureAudio();
  if (!navigator.requestMIDIAccess){ el.midiStatus.textContent = 'this browser has no Web MIDI: use Chrome or Edge'; return; }
  try {
    midi = await navigator.requestMIDIAccess();
    midi.onstatechange = refreshInputs; refreshInputs();
    midiReady = true; el.calBtn.disabled = false; el.measureBtn.disabled = false; el.padMeasureBtn.disabled = false;
    el.connectBtn.textContent = 'MIDI connected';
  } catch(err){ el.midiStatus.textContent = 'permission denied or unavailable (' + err.message + ')'; }
};

