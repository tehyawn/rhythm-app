// Pads, voices, built-in exercises and the rhythm generator.
// Classic scripts (not modules) so the app also runs when opened as a local file.
'use strict';
// =====================================================================
// Pads and voices
// =====================================================================
const PADS = {
  36:'Kick', 38:'Snare', 40:'Snare rim', 37:'Snare x-stick',
  48:'Tom 1', 50:'Tom 1 rim', 45:'Tom 2', 47:'Tom 2 rim', 43:'Tom 3', 58:'Tom 3 rim',
  46:'Hi-hat open', 26:'Hi-hat open edge', 42:'Hi-hat closed', 22:'Hi-hat closed edge', 44:'Hi-hat pedal',
  49:'Crash', 55:'Crash edge', 57:'Crash 2', 52:'Crash 2 edge',
  51:'Ride', 59:'Ride edge', 53:'Ride bell', 60:'SPD::ONE pad', 0:'Keyboard'
};
const padName = n => PADS[n] ?? ('Note ' + n);
const NOTE_TO_VOICE = {36:'K',38:'S',40:'S',37:'S',60:'S',0:'S',48:'T1',50:'T1',45:'T2',47:'T2',43:'T3',58:'T3',
  42:'H',22:'H',46:'H',26:'H',44:'HP',49:'C',55:'C',57:'C',52:'C',51:'R',59:'R',53:'R'};
// Staff position in half-spaces below the top line (negative = above). x = cross notehead.
const VOICE = {C:{pos:-2,x:true,name:'Crash'}, H:{pos:-1,x:true,name:'Hi-hat'}, R:{pos:0,x:true,name:'Ride'},
  T1:{pos:1,name:'Tom 1'}, T2:{pos:2,name:'Tom 2'}, S:{pos:3,name:'Snare'}, T3:{pos:5,name:'Floor tom'},
  K:{pos:7,name:'Kick'}, HP:{pos:9,x:true,name:'Hi-hat pedal'}};

// =====================================================================
// Exercises. Strings use x for a hit, - for nothing; grid 4 = 16ths, 3 = 8th triplets.
// Internally everything lives on a 12-steps-per-beat grid so 16ths and triplets can mix.
// =====================================================================
function makePattern(id, group, name, beats, grid, voices, opts = {}){
  const steps = {};
  let len = 0;
  for (const [v, str] of Object.entries(voices)){
    const s = str.replace(/\s/g, ''); len = Math.max(len, s.length);
    [...s].forEach((c, i) => { if (c === 'x'){ const st = i * (12 / grid); (steps[st] ??= []).push(v); } });
  }
  const bars = Math.round(len / (beats * grid));
  return {id, group, name, beats, bars, steps, kit: Object.keys(voices).length > 1, sticking: opts.sticking ? opts.sticking.replace(/\s/g,'') : null};
}
const PATTERNS = [
  makePattern('q','Rhythm reading','Quarter notes',4,4,{S:'x---x---x---x---'}),
  makePattern('e','Rhythm reading','8th notes',4,4,{S:'x-x-x-x-x-x-x-x-'}),
  makePattern('s','Rhythm reading','16th notes',4,4,{S:'xxxxxxxxxxxxxxxx'}),
  makePattern('t','Rhythm reading','8th-note triplets',4,3,{S:'xxxxxxxxxxxx'}),
  makePattern('gal','Rhythm reading','Gallop: 8th + two 16ths',4,4,{S:'x-xxx-xxx-xxx-xx'}),
  makePattern('rgal','Rhythm reading','Reverse gallop: two 16ths + 8th',4,4,{S:'xxx-xxx-xxx-xxx-'}),
  makePattern('off','Rhythm reading','Off-beat 8ths',4,4,{S:'--x---x---x---x-'}),
  makePattern('dot','Rhythm reading','Dotted 8th + 16th',4,4,{S:'x--xx--xx--xx--x'}),
  makePattern('sync','Rhythm reading','Syncopated 16ths (2 bars)',4,4,{S:'x--x --x- x--x --x-  x-x- -x-x x--x -x--'}),
  makePattern('waltz','Rhythm reading','3/4 8th notes',3,4,{S:'x-x-x-x-x-x-'}),
  makePattern('ss','Rudiments','Single strokes (16ths)',4,4,{S:'xxxxxxxxxxxxxxxx'},{sticking:'RLRL RLRL RLRL RLRL'}),
  makePattern('ds','Rudiments','Double strokes (16ths)',4,4,{S:'xxxxxxxxxxxxxxxx'},{sticking:'RRLL RRLL RRLL RRLL'}),
  makePattern('pd','Rudiments','Paradiddle',4,4,{S:'xxxxxxxxxxxxxxxx'},{sticking:'RLRR LRLL RLRR LRLL'}),
  makePattern('pdd','Rudiments','Paradiddle-diddle (triplets)',4,3,{S:'xxxxxxxxxxxx'},{sticking:'RLR RLL RLR RLL'}),
  makePattern('rock8','Kit grooves','Rock beat, 8th hi-hats',4,4,{H:'x-x-x-x-x-x-x-x-',S:'----x-------x---',K:'x-------x-x-----'}),
  makePattern('rock16','Kit grooves','Rock beat, 16th hi-hats',4,4,{H:'xxxxxxxxxxxxxxxx',S:'----x-------x---',K:'x-----x-x-------'}),
  makePattern('funk','Kit grooves','Funk groove',4,4,{H:'x-x-x-x-x-x-x-x-',S:'----x--x-x--x---',K:'x-x-------x--x--'}),
];
let generated = null;

// Rhythm generator: one rhythmic cell per beat, chosen from the note values you allow.
const CELLS = [
  {pos:[0], need:['q']}, {pos:[], need:['q','r']},
  {pos:[0,6], need:['e']}, {pos:[6], need:['e','r']},
  {pos:[0,3,6,9], need:['s']}, {pos:[0,6,9], need:['s','e']}, {pos:[0,3,6], need:['s','e']},
  {pos:[0,9], need:['s','e']}, {pos:[0,3,9], need:['s','e']}, {pos:[3,6,9], need:['s','r']}, {pos:[6,9], need:['s','e','r']},
  {pos:[0,4,8], need:['t']}, {pos:[0,8], need:['t','r']}, {pos:[4,8], need:['t','r']},
];
function generatePattern(){
  const allow = new Set(['q','e','s','t','r'].filter(k => $('g' + k).checked));
  let cells = CELLS.filter(c => c.need.every(n => allow.has(n)));
  if (!cells.length) cells = [CELLS[0]];
  const beats = +$('genBeats').value, bars = +$('genBars').value;
  const steps = {};
  for (let b = 0; b < beats * bars; b++){
    let cell = cells[Math.floor(Math.random() * cells.length)];
    if (b % beats === 0 && b === 0 && !cell.pos.includes(0)){ const starts = cells.filter(c => c.pos.includes(0)); if (starts.length) cell = starts[Math.floor(Math.random()*starts.length)]; }
    cell.pos.forEach(p => (steps[b * 12 + p] ??= []).push('S'));
  }
  generated = {id:'gen', group:'Generated', name:'Generated rhythm', beats, bars, steps, kit:false, sticking:null};
  return generated;
}

