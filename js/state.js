// Page elements, shared state and the audio clock.
// Classic scripts (not modules) so the app also runs when opened as a local file.
'use strict';
// =====================================================================
// Elements & state
// =====================================================================
const $ = id => document.getElementById(id);
const el = {};
['connectBtn','inputSel','midiStatus','btNote','patSel','genBox','genBtn','bpmNum','bpm','listenSel',
 'takesTable','cardWrap','card','modeSel','matchPads',
 'subClick','countIn','vol','volVal','pbVol','pbVolVal','startBtn','resetBtn','measureBtn','padMeasureBtn','measureBox','mStep','mText','mGo','mCancel','autoBtn','calBtn','lat','latShow',
 'calMsg','beatLights','gradeRow','lastLabel','arrowL','arrowR','lastMs','lastPad','needle','notation','passLine','offer','offerText','offerBtns','tempoStrip','tempoHint',
 'loopHint','summary','nudge','sScore','sScoreLabel','sCons','sPlace','sPerf','sGood','sMiss','histCanvas','padTable','progTable']
 .forEach(id => el[id] = $(id));

// Difficulty levels. Each is defined by a reference player's timing spread (see windowsFor), so a player
// at that level's standard gets similar results at every tempo and note value:
//   f      spread relative to a professional drummer      k      tightness relative to that spread
//   early  extra room on the early side (new players naturally anticipate the click)
//   cap    largest Perfect window (ms), keeps the top levels demanding at slow tempos
//   points for Perfect, Good, Off (near-misses earn less as the level rises)
//   extra  points lost per extra hit   grace  loop-restart allowance on the first note of a pass
//   up     when to offer the next level: this many passes in a row at this Perfect share
const MODES = {
  beginner:    {label:'Beginner',    f:3.4, k:1.00, early:1.20, cap:45, points:[100, 80, 50], extra:2, grace:1.30, up:{passes:3, perfect:0.75}},
  learning:    {label:'Learning',    f:2.4, k:1.00, early:1.10, cap:32, points:[100, 75, 40], extra:3, grace:1.20, up:{passes:3, perfect:0.80}},
  practice:    {label:'Practice',    f:1.8, k:1.00, early:1.00, cap:22, points:[100, 70, 30], extra:5, grace:1.15, up:{passes:3, perfect:0.85}},
  performance: {label:'Performance', f:1.3, k:0.95, early:1.00, cap:16, points:[100, 55, 15], extra:6, grace:1.10, up:{passes:5, perfect:0.90}},
  studio:      {label:'Studio',      f:1.0, k:0.85, early:1.00, cap:12, points:[100, 40,  0], extra:8, grace:1.00, up:{passes:5, perfect:0.90}},
};
const MODE_ORDER = ['beginner','learning','practice','performance','studio'];
const POINTS = {Perfect:100, Good:70, Off:30, Miss:0};   // neutral scale, used to rank weak spots in review
const pointsFor = (mode, grade) => { const p = (MODES[mode] || MODES.practice).points; return grade === 'Perfect' ? p[0] : grade === 'Good' ? p[1] : grade === 'Off' ? p[2] : 0; };

let ctx = null, midi = null, midiReady = false;
let pattern = PATTERNS[0];
let events = [];           // [{step, voices, stick}] for the whole exercise
let loopA = 0, loopB = 0;  // looped bar range (inclusive)
let T = null;              // running transport
let latencyMs = 0, btFloor = 0;
let session = null;
let headMap = new Map();   // "ev|voice" -> svg group
let layout = null;         // notation geometry
let offerDismissedAt = -1;

// "How do you listen?": sound takes ~3 ms per metre, added on top of the latency offset.
const LISTEN = {headphones:0, desk:3, room:8, included:0};
function listenMs(){ return LISTEN[el.listenSel.value] ?? 0; }
function totalLatency(){ return latencyMs + listenMs(); }
function showLatency(){ const l = listenMs(); el.latShow.textContent = latencyMs + ' ms' + (l ? ` + ${l} ms listening` : ''); }
try { const v = localStorage.getItem('dtp-listen'); if (v && LISTEN[v] != null) el.listenSel.value = v; } catch(e) {}

// Last tempo used per exercise
function loadTempos(){ try { return JSON.parse(localStorage.getItem('dtp-tempos')) || {}; } catch(e){ return {}; } }
function rememberTempo(id, bpm){ const m = loadTempos(); m[id] = bpm; try { localStorage.setItem('dtp-tempos', JSON.stringify(m)); } catch(e) {} }

try { latencyMs = Number(localStorage.getItem('dtp-latency')) || 0; } catch(e) {}
el.lat.value = latencyMs; showLatency();

const getVar = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fmt = ms => (ms > 0 ? '+' : ms < 0 ? '−' : '') + Math.abs(ms).toFixed(1) + ' ms';
const GRADE_COLOR = g => getVar({Perfect:'--good', Good:'--ok', Off:'--off', Miss:'--bad'}[g]);

function newSession(){
  session = {hits:[], misses:0, extras:0, passes:[]};
}
newSession();

// =====================================================================
// Audio clock
// =====================================================================
// Two mixer buses, so the faders change the level of sounds that are already scheduled.
let clickBus = null, playbackBus = null, noiseBuf = null;
const MASTER_BOOST = 10 ** (10 / 20);   // +10 dB on click and playback
const SHAPER_RANGE = 4;                  // the limiter handles levels up to 4× full scale
const faderGain = v => (v / 100) ** 2;            // a fader feels more natural on a squared curve
function ensureAudio(){
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)({latencyHint:'interactive'});
  if (ctx.state === 'suspended') ctx.resume();
  if (!clickBus){
    // Master: +10 dB, then a soft limiter so loud settings get louder instead of distorting.
    // A WaveShaper adds no delay (a compressor would add several ms and shift the click's timing).
    const master = ctx.createGain(); master.gain.value = MASTER_BOOST;
    const pre = ctx.createGain(); pre.gain.value = 1 / SHAPER_RANGE;          // shaper input is −1..1
    const shaper = ctx.createWaveShaper(); shaper.oversample = 'none';
    const n = 4096, curve = new Float32Array(n);
    for (let i = 0; i < n; i++){ const x = (i / (n - 1) * 2 - 1) * SHAPER_RANGE, a = Math.abs(x);
      curve[i] = Math.sign(x) * (a < 0.8 ? a : 0.8 + 0.19 * Math.tanh((a - 0.8) / 0.19)); }   // linear to 0.8, then eases to 0.99
    shaper.curve = curve;
    master.connect(pre).connect(shaper).connect(ctx.destination);
    clickBus = ctx.createGain(); clickBus.gain.value = faderGain(+el.vol.value); clickBus.connect(master);
    playbackBus = ctx.createGain(); playbackBus.gain.value = faderGain(+el.pbVol.value); playbackBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
}
function setFader(input, label, bus, key){
  label.textContent = input.value + '%';
  if (bus) bus.gain.setTargetAtTime(faderGain(+input.value), ctx.currentTime, 0.02);
  try { localStorage.setItem(key, input.value); } catch(e) {}
}
try {
  const v = localStorage.getItem('dtp-vol'), p = localStorage.getItem('dtp-pbvol');
  if (v != null) el.vol.value = v; if (p != null) el.pbVol.value = p;
} catch(e) {}
el.volVal.textContent = el.vol.value + '%'; el.pbVolVal.textContent = el.pbVol.value + '%';
el.vol.oninput = () => setFader(el.vol, el.volVal, clickBus, 'dtp-vol');
el.pbVol.oninput = () => setFader(el.pbVol, el.pbVolVal, playbackBus, 'dtp-pbvol');
// Map a performance.now() timestamp onto the audio clock, in "when you hear it" terms.
function perfToAudio(perfMs){
  if (ctx.getOutputTimestamp){
    const ts = ctx.getOutputTimestamp();
    if (ts.performanceTime) return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
  }
  return ctx.currentTime - (performance.now() - perfMs) / 1000;
}
function click(time, kind, out = clickBus){
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.frequency.value = kind === 'accent' ? 1760 : kind === 'beat' ? 1175 : 880;
  const peak = kind === 'sub' ? 0.35 : 1;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(peak, time + 0.001);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
  osc.connect(gain).connect(out);
  osc.start(time); osc.stop(time + 0.06);
}
// Simple synthesized drum sounds for replaying takes, chosen by pad and scaled by velocity.
function drumSound(time, note, vel, out = playbackBus){
  const v = NOTE_TO_VOICE[note] || 'S', level = Math.max(0.05, (vel / 127) ** 1.5);
  const env = (node, peak, decay) => { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(peak * level, time + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    node.connect(g).connect(out); return g; };
  const noise = (type, freq, q, peak, decay) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f); env(f, peak, decay); s.start(time); s.stop(time + decay + 0.02); };
  const tone = (from, to, peak, decay) => { const o = ctx.createOscillator(); o.frequency.setValueAtTime(from, time);
    o.frequency.exponentialRampToValueAtTime(to, time + decay * 0.6); env(o, peak, decay); o.start(time); o.stop(time + decay + 0.02); };
  if (v === 'K') tone(140, 48, 1.0, 0.32);
  else if (v === 'H') noise('highpass', 7000, 0.7, 0.5, 0.05);
  else if (v === 'HP') noise('highpass', 6000, 0.7, 0.35, 0.04);
  else if (v === 'C') noise('highpass', 4500, 0.5, 0.45, 1.1);
  else if (v === 'R') { noise('bandpass', 6500, 1.2, 0.4, 0.5); tone(3200, 3100, 0.05, 0.4); }
  else if (v === 'T1' || v === 'T2' || v === 'T3') { const f = {T1:230, T2:180, T3:130}[v]; tone(f * 1.3, f, 0.8, 0.35); }
  else { noise('bandpass', 1900, 0.8, 0.9, 0.16); tone(220, 160, 0.45, 0.09); }   // snare / pad
}

