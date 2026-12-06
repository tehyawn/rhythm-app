// Latency: manual offset, quick estimate, mic measurement and pad loopback.
// Classic scripts (not modules) so the app also runs when opened as a local file.
'use strict';
// =====================================================================
// Latency: manual, quick estimate, measured with test signal
// =====================================================================
function setLatency(v){
  latencyMs = v; el.lat.value = v; showLatency();
  try { localStorage.setItem('dtp-latency', String(v)); } catch(e) {}
}
el.lat.onchange = () => setLatency(Math.round(+el.lat.value || 0));
el.listenSel.onchange = () => { try { localStorage.setItem('dtp-listen', el.listenSel.value); } catch(e) {} showLatency(); drawHist(); el.listenSel.blur(); };
el.autoBtn.onclick = async () => {
  ensureAudio(); try { await ctx.resume(); } catch(e) {}
  const o = ctx.createOscillator(), g = ctx.createGain(); g.gain.value = 0; o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.05);
  await new Promise(r => setTimeout(r, 300));
  const outMs = ((ctx.baseLatency || 0) + (ctx.outputLatency || 0)) * 1000, midiMs = 3;
  const ts = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null, compensated = !!(ts && ts.performanceTime);
  const total = Math.round((compensated ? 0 : outMs) + midiMs);
  setLatency(total);
  el.calMsg.textContent = compensated
    ? `Quick estimate: audio output (${outMs.toFixed(1)} ms) is already corrected for, leaving ~${midiMs} ms of USB MIDI. Offset ${total} ms.`
    : `Quick estimate: audio output ${outMs.toFixed(1)} ms + USB MIDI ~${midiMs} ms = ${total} ms.`;
};
el.calBtn.onclick = () => start(true);

// Step 1: test clicks -> mic gives round trip R (output + mic delay).
// Step 2: stick on pad -> D = MIDI time − mic time. Offset = R + D; the mic delay cancels out.
let M = null;
const REC_CODE = `class Rec extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage({t:currentTime,d:c.slice(0)});return true}}registerProcessor('dtp-rec',Rec);`;
async function startRecorder(){
  ensureAudio(); await ctx.resume();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false, noiseSuppression:false, autoGainControl:false}}); }
  catch(err){ err.isMic = true; throw err; }
  const src = ctx.createMediaStreamSource(stream), mute = ctx.createGain(); mute.gain.value = 0;
  M.blocks = [];
  let node = null;
  // AudioWorklet is the modern way, but Chrome refuses it on pages opened as local files.
  // Fall back to ScriptProcessor: its timestamps carry a constant offset, which cancels out
  // because both measurement steps use the same recorder.
  if (location.protocol !== 'file:'){
    try {
      if (!M.workletLoaded){ await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([REC_CODE], {type:'application/javascript'}))); M.workletLoaded = true; }
      node = new AudioWorkletNode(ctx, 'dtp-rec');
      node.port.onmessage = e => M.blocks.push(e.data);
    } catch(e){ node = null; }
  }
  if (!node){
    node = ctx.createScriptProcessor(1024, 1, 1);
    node.onaudioprocess = e => M.blocks.push({t: e.playbackTime, d: e.inputBuffer.getChannelData(0).slice(0)});
  }
  src.connect(node).connect(mute).connect(ctx.destination);
  M.rec = {stream, src, node, mute};
}
function stopRecorder(){
  if (!M || !M.rec) return;
  if (M.rec.node.port) M.rec.node.port.onmessage = null; else M.rec.node.onaudioprocess = null;
  try { M.rec.src.disconnect(); M.rec.node.disconnect(); M.rec.mute.disconnect(); } catch(e) {}
  M.rec.stream.getTracks().forEach(t => t.stop()); M.rec = null;
}
function findOnset(t1, t2){
  const sr = ctx.sampleRate, pre = [], win = [];
  for (const b of M.blocks){
    if (b.t + b.d.length / sr < t1 - 0.1 || b.t > t2) continue;
    for (let i = 0; i < b.d.length; i++){ const t = b.t + i / sr; if (t >= t1 - 0.1 && t < t1) pre.push(Math.abs(b.d[i])); else if (t >= t1 && t <= t2) win.push([t, Math.abs(b.d[i])]); }
  }
  if (pre.length < 50 || win.length < 100) return null;
  const floor = pre.reduce((a,v) => a + v, 0) / pre.length + 1e-6;
  let peak = 0; for (const p of win) if (p[1] > peak) peak = p[1];
  if (peak < floor * 8) return null;
  const thr = Math.max(peak * 0.3, floor * 6);
  for (const [t, v] of win) if (v >= thr) return t;
  return null;
}
function testPulse(time){
  const len = Math.round(ctx.sampleRate * 0.004), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.9 * (1 - i / len);
  const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(time);
}
function showStep(step, title, html, goLabel){
  el.measureBox.hidden = false; el.mStep.textContent = title; el.mText.innerHTML = html;
  el.mGo.textContent = goLabel || 'Run'; el.mGo.disabled = false; el.mGo.hidden = !goLabel;
  el.mCancel.textContent = step === 0 ? 'Close' : 'Cancel'; M.step = step;
  el.measureBox.scrollIntoView({block:'nearest', behavior:'smooth'});
}
el.measureBtn.onclick = () => {
  if (T) stop();
  M = {step:1, workletLoaded: M && M.workletLoaded};
  showStep(1, 'Step 1 of 2: test clicks', "Turn the volume up and keep the room quiet. If you practise on <b>speakers</b>, put the microphone (or the laptop) roughly where your head is when you play, so the speaker distance is measured too. If you practise on <b>wired headphones</b>, hold one ear cup against the microphone. Then press Run; Chrome will ask to use the microphone.", 'Run');
};
async function runStep1(){
  el.mGo.disabled = true;
  try { await startRecorder(); } catch(err){ showStep(1, err.isMic ? 'Microphone not available' : 'Recording failed', err.isMic ? 'Chrome could not use the microphone (' + err.message + '). Allow it via the icon left of the address bar and try again, or use Quick estimate.' : 'The microphone is allowed, but recording failed (' + err.message + '). Please tell Claude this message.', 'Try again'); return; }
  el.mText.textContent = 'Playing 10 test clicks…';
  await new Promise(r => setTimeout(r, 400));
  const t0 = ctx.currentTime + 0.3, gap = 0.45, times = [];
  for (let k = 0; k < 10; k++){ const t = t0 + k * gap; times.push(t); testPulse(t); }
  await new Promise(r => setTimeout(r, (0.3 + 10 * gap + 0.6) * 1000));
  const rts = times.map(t => { const o = findOnset(t, t + 0.35); return o == null ? null : (o - t) * 1000; }).filter(x => x != null && x > 0);
  stopRecorder();
  if (rts.length < 6){ showStep(1, "Step 1: couldn't hear the clicks", `Only ${rts.length} of 10 were picked up. Turn the volume up, move the speaker or ear cup closer to the microphone, and try again.`, 'Try again'); return; }
  M.R = median(rts); M.Rspread = iqr(rts);
  showStep(2, 'Step 2 of 2: stick on pad', `Round trip measured: <b>${M.R.toFixed(1)} ms</b> (${rts.length}/10 clicks heard).<br><br>Put the microphone close to the pad. Press Run, then hit the pad firmly <b>10 times, about once a second</b>. Timing doesn't matter; only the click of the stick does.`, 'Run');
}
async function runStep2(){
  el.mGo.disabled = true;
  try { await startRecorder(); } catch(err){ showStep(2, err.isMic ? 'Microphone not available' : 'Recording failed', err.message, 'Try again'); return; }
  M.hits = []; M.listening = true; el.mGo.hidden = true;
  el.mText.innerHTML = 'Listening… hit the pad about once a second. <b>0 / 10</b>';
  const mine = M;
  M.timeout = setTimeout(() => { if (M === mine && M.listening){ M.listening = false; finishStep2(); } }, 20000);
}
function measureHit(perfMs){
  if (M.hits.length && perfMs - M.hits.at(-1).perf < 400) return;
  M.hits.push({perf: perfMs, a: perfToAudio(perfMs)});
  el.mText.innerHTML = `Listening… hit the pad about once a second. <b>${M.hits.length} / 10</b>`;
  if (M.hits.length >= 10){ M.listening = false; clearTimeout(M.timeout); setTimeout(finishStep2, 500); }
}
function finishStep2(){
  const ds = M.hits.map(h => { const m = findOnset(h.a - 0.25, h.a + 0.25); return m == null ? null : (h.a - m) * 1000; }).filter(x => x != null);
  stopRecorder();
  if (ds.length < 6){ showStep(2, "Step 2: couldn't hear the stick", `The microphone picked up ${ds.length} of 10 hits. Move it closer to the pad, hit a bit harder, and try again.`, 'Try again'); return; }
  const D = median(ds), total = Math.round(M.R + D), spread = iqr(ds);
  setLatency(total);
  // The measurement already includes the distance to wherever the mic was, so don't add a listening offset on top.
  el.listenSel.value = 'included'; try { localStorage.setItem('dtp-listen', 'included'); } catch(e) {} showLatency();
  const verdict = spread <= 4 && M.Rspread <= 4 ? 'Solid' : spread <= 10 ? 'OK' : 'Rough: consider running it again';
  showStep(0, 'Done: offset set to ' + total + ' ms', `<b>${verdict}.</b><br>Round trip (output + mic): ${M.R.toFixed(1)} ms<br>Pad vs microphone: ${fmt(D)} (spread ${spread.toFixed(1)} ms)<br>Offset = <b>${total} ms</b><br>"How do you listen?" is now set to <i>Measured with the mic</i>, so speaker distance isn't added twice.<br><br>Rerun this if you change speakers, headphones or pads.`, null);
  el.calMsg.textContent = `Measured with test signal: ${total} ms (${verdict}).`;
}
el.mGo.onclick = () => { if (M.step === 1) runStep1(); else if (M.step === 2) runStep2(); else if (M.step === 'pad') runPad(); };
el.mCancel.onclick = () => { if (M){ M.listening = false; M.padListening = false; clearTimeout(M.timeout); stopRecorder(); } el.measureBox.hidden = true; };


// ---------- Pad loopback (no microphone) ----------
// The app plays thumps; the pad, sitting on the speaker, triggers from the vibration.
// Time from thump to MIDI note = audio output delay + pad + USB MIDI: exactly what scoring must correct for.
function thump(time){
  const sr = ctx.sampleRate, len = Math.round(sr * 0.06), buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++){
    const t = i / sr, env = Math.exp(-t / 0.018);
    d[i] = 0.95 * env * Math.sin(2 * Math.PI * 90 * t) + (i < sr * 0.003 ? (Math.random() * 2 - 1) * 0.6 : 0);
  }
  const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(time);
}
el.padMeasureBtn.onclick = () => {
  if (T) stop();
  M = {step:'pad', workletLoaded: M && M.workletLoaded};
  showStep('pad', 'Measure with the pad',
    'Turn the SPD::ONE <b>THRES</b> knob all the way down and <b>SENS</b> all the way up. Turn the volume up. Place the pad on top of your speaker, or press a headphone ear cup firmly onto the pad (use the same speakers or headphones you practise with). Keep your hands off the pad, then press Run. It plays 12 thumps.', 'Run');
};
async function runPad(){
  ensureAudio(); await ctx.resume();
  el.mGo.disabled = true;
  M.padHits = []; M.padListening = true;
  const t0 = ctx.currentTime + 0.5, gap = 0.6, n = 12;
  M.pulses = Array.from({length:n}, (_, k) => t0 + k * gap);
  M.pulses.forEach(thump);
  el.mText.innerHTML = 'Playing thumps… <b>0</b> triggers so far.';
  await new Promise(r => setTimeout(r, (0.5 + n * gap + 0.4) * 1000));
  M.padListening = false;
  // The pulse times are on the audio clock; MIDI hits are mapped to "when you hear it" on the same clock.
  const diffs = M.pulses.map(t => { const h = M.padHits.find(a => a >= t - 0.05 && a <= t + 0.3); return h == null ? null : (h - t) * 1000; }).filter(x => x != null);
  if (diffs.length < 6){
    showStep('pad', "Couldn't trigger the pad reliably",
      `Only ${diffs.length} of ${n} thumps triggered it. Lower THRES further, raise SENS, turn the volume up, or press the ear cup harder against the pad, then try again. If it still won't trigger, use a microphone (an iPhone or USB webcam works) with Measure latency.`, 'Try again');
    return;
  }
  const off = median(diffs), spread = iqr(diffs), total = Math.round(off);
  setLatency(total);
  const verdict = spread <= 4 ? 'Solid' : spread <= 10 ? 'OK' : 'Rough: consider running it again';
  showStep(0, 'Done: offset set to ' + total + ' ms',
    `<b>${verdict}.</b> ${diffs.length} of ${n} thumps triggered the pad; spread ${spread.toFixed(1)} ms.<br><br><b>Now turn THRES and SENS back to your normal playing settings.</b> Rerun this if you change speakers, headphones or pads.`, null);
  el.calMsg.textContent = `Measured with the pad: ${total} ms (${verdict}).`;
}
function padHit(perfMs){
  const a = perfToAudio(perfMs);
  if (M.padHits.length && a - M.padHits.at(-1) < 0.15) return;   // ignore re-triggers from the same thump
  M.padHits.push(a);
  el.mText.innerHTML = `Playing thumps… <b>${M.padHits.length}</b> triggers so far.`;
}

