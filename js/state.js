// Page elements, shared state and the audio clock.
// Classic scripts (not modules) so the app also runs when opened as a local file.
'use strict';
// =====================================================================
// Elements & state
// =====================================================================
const $ = id => document.getElementById(id);
const el = {};
['connectBtn','inputSel','midiStatus','btNote','patSel','genBox','genBtn','bpmNum','bpm','listenSel','tapSel','tapScale','tapHalf','tapDouble',
 'gameTarget','memBtn','driftBtn','gameBox','gameText','gameCanvas','gameBtns','takesTable','cardWrap','card','modeSel','feel','matchPads',
 'subClick','countIn','vol','startBtn','resetBtn','measureBtn','padMeasureBtn','measureBox','mStep','mText','mGo','mCancel','autoBtn','calBtn','lat','latShow',
 'calMsg','beatLights','gradeRow','lastLabel','arrowL','arrowR','lastMs','lastPad','needle','notation','passLine','offer','offerText','offerMode',
 'offerTempo','offerNo','loopHint','summary','nudge','sScore','sCons','sPlace','sPerf','sGood','sMiss','histCanvas','padTable','progTable']
 .forEach(id => el[id] = $(id));

const MODES = {learning:{mult:1.5,label:'Learning'}, practice:{mult:1,label:'Practice'}, performance:{mult:0.75,label:'Performance'}, studio:{mult:0.5,label:'Studio'}};
const MODE_ORDER = ['learning','practice','performance','studio'];
const POINTS = {Perfect:100, Good:70, Off:30, Miss:0};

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
  session = {hits:[], misses:0, extras:0, passes:[], feelBuf:[]};
}
newSession();

// =====================================================================
// Audio clock
// =====================================================================
function ensureAudio(){
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)({latencyHint:'interactive'});
  if (ctx.state === 'suspended') ctx.resume();
}
// Map a performance.now() timestamp onto the audio clock, in "when you hear it" terms.
function perfToAudio(perfMs){
  if (ctx.getOutputTimestamp){
    const ts = ctx.getOutputTimestamp();
    if (ts.performanceTime) return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
  }
  return ctx.currentTime - (performance.now() - perfMs) / 1000;
}
function click(time, kind){
  const vol = el.vol.value / 100;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.frequency.value = kind === 'accent' ? 1760 : kind === 'beat' ? 1175 : 880;
  const peak = (kind === 'sub' ? 0.35 : 1) * vol;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), time + 0.001);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
  osc.connect(gain).connect(ctx.destination);
  osc.start(time); osc.stop(time + 0.06);
}

