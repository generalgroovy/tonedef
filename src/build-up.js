import { clone, defaultPracticeOptions, positionChoices, validateProject } from './model.js';
import { generatedDuration } from './exercises.js';
import { LEVELS, ladderProblem, phraseSpace } from './combinations.js';

export function levelNumber(rule) {
  return LEVELS.findIndex(l=>l.pool===rule.pool && l.size===rule.size)+1;
}
export function changeLadder(project, field, value) {
  const next = clone(project);
  const practice = next.practice ??= defaultPracticeOptions();
  if (field==='off') delete practice.ladder;
  else {
    const rule = practice.ladder ??= {...LEVELS[0], kind:'order', start:null, rank:0};
    rule.rank = 0;
    if (field==='level') {
      if (!Number.isInteger(value) || !LEVELS[value-1]) throw Error('Choose a level from 1 to 9.');
      Object.assign(rule, LEVELS[value-1]);
    } else if (['start','pool','kind','size'].includes(field)) {
      rule[field] = value;
      if (rule.kind!=='return' && rule.size > rule.pool) {
        if (field==='size') rule.pool = rule.size;
        else rule.size = rule.pool;
      }
    } else if (field!=='on') throw Error('Unknown practice choice.');
  }
  return validateProject(next);
}

function samePosition(a,b) { return a.stringId===b.stringId && a.fret===b.fret; }

// Keep a single playable representative for each pitch. A second location
// for the same pitch must not inflate the number of audible patterns.
function palette(project, rule) {
  const {settings:s, practice} = project;
  const byPitch = new Map();
  for (const n of positionChoices(s)) {
    if (!practice.stringIds.includes(n.stringId)) continue;
    if (!byPitch.has(n.midi)) byPitch.set(n.midi,[]);
    byPitch.get(n.midi).push(n);
  }
  const pitches = [...byPitch.keys()].sort((a,b)=>a-b);
  const fail = problem => ({problem,pitches,notes:[],total:0});
  if (pitches.length < rule.pool) return fail(`Only ${pitches.length} different notes fit. Choose fewer notes or widen the strings, fret or pitch range.`);
  // Start close to the nut on the home pitch with room for this level.
  // When the tonic cannot fit, use the lowest playable group.
  const possible = pitches.slice(0,pitches.length-rule.pool+1);
  const fret = midi => Math.min(...byPitch.get(midi).map(n=>n.fret));
  const home = possible.filter(m=>m%12===s.tonic).sort((a,b)=>fret(a)-fret(b))[0];
  const start = rule.start ?? home ?? pitches[0];
  if (!pitches.includes(start)) return fail('This starting note is outside your choices. Choose Auto or another available note.');
  if (!possible.includes(start)) return fail('There are too few notes above this starting note. Choose Auto or start lower.');
  const notes = [];
  for (const midi of pitches.slice(pitches.indexOf(start),pitches.indexOf(start)+rule.pool)) {
    const prev = notes.at(-1);
    const cost = n => n.fret + (prev && prev.stringId!==n.stringId ? 2 : 0);
    notes.push(byPitch.get(midi).sort((a,b)=>cost(a)-cost(b))[0]);
  }
  return {notes,pitches};
}

export function buildUpPlan(project) {
  const rule = project.practice?.ladder, s = project.settings;
  const problem = ladderProblem(rule);
  if (problem) throw Error(problem);
  const plan = palette(project,rule);
  if (plan.problem) return plan;
  const fail = problem => ({...plan, problem, total:0});
  const fixed = [];
  for (const [i,e] of project.events.entries()) {
    if (!e.locked) continue;
    if (i>=rule.size) return fail(`Step ${i+1} is kept. Choose more steps or release it first.`);
    if (e.notes.length!==1) return fail(`Kept step ${i+1} needs a single note. Release it to build up.`);
    const n=e.notes[0], midi=s['open'+n.stringId.slice(1)]+n.fret;
    const index=plan.notes.findIndex(p=>p.midi===midi);
    if (index<0 || !project.practice.stringIds.includes(n.stringId) ||
        !positionChoices(s).some(p=>samePosition(p,n)))
      return fail(`Kept step ${i+1} is outside these choices. Include its pitch and position or release it.`);
    fixed[i]=index;
  }
  const space = phraseSpace(plan.notes.map(n=>n.midi),rule,s.maxLeap,fixed);
  if (!space.total) return fail('No order fits. Allow a larger jump, try a different order or release kept steps.');
  const at = rank => space.at(rank,true);
  const selected = rule.rank && rule.rank<=space.total ? at(rule.rank) : null;
  const matches = selected && project.events.length===rule.size && selected.every((n,i)=>{
    const event=project.events[i];
    return event.locked || (event.notes.length===1 && samePosition(event.notes[0],plan.notes[n]) &&
      event.duration===generatedDuration(s,i) && event.picking===s.picking &&
      (event.picking!=='fingers' || event.fingers===s.fingerPattern));
  });
  return {...plan, total:space.total, at, current:matches ? rule.rank : 0};
}

// Never overwrite the regular generator's seed, recipes or randomization.
// The worker returns ordinary editable events and one small practice cursor.
export function generateBuildUp(project, action='next') {
  validateProject(project);
  const old=project.practice.ladder;
  let next=clone(project);
  if (action==='harder') {
    const level=levelNumber(old);
    if (!level || level===LEVELS.length) throw Error('Choose another level or change the rules.');
    next=changeLadder(project,'level',level+1);
  }
  const plan=buildUpPlan(next);
  if (plan.problem) throw Error(plan.problem);
  const {current,total}=plan;
  const rank = action==='next' ? current===total ? 1 : current+1 :
    action==='back' ? Math.max(1,current-1) :
    action==='replay' ? current || 1 : action==='harder' ? 1 : action;
  const order=plan.at(rank);
  const s=next.settings, taken=new Set();
  for(const event of next.events) if(event.locked) {
    taken.add(event.id);
    for(const n of event.notes) taken.add(n.id);
  }
  function unique(base) {
    while(taken.has(base)) base+='-';
    taken.add(base);
    return base;
  }
  next.events=order.map((index,i)=>{
    if (next.events[i]?.locked) return next.events[i];
    const {stringId,fret}=plan.notes[index];
    const id=unique(`up-${rank}-${i}`);
    return {id,kind:'melody',duration:generatedDuration(s,i),locked:false,
      notes:[{id:unique(id+'-n'),stringId,fret}],picking:s.picking,fingers:s.fingerPattern,interpretation:null};
  });
  next.selectedId=next.events[0].id;
  next.practice.ladder.rank=rank;
  return {project:validateProject(next),changed:[],choices:{rank,total}};
}
