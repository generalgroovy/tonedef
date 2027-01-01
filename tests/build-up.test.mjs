import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, phraseSpace } from '../src/combinations.js';
import { buildUpPlan, changeLadder, generateBuildUp, levelNumber } from '../src/build-up.js';
import { defaultProject, importProject, midiOf, validateProject, History } from '../src/model.js';
import { practiceGenerate } from '../src/practice-options.js';
import { applyExerciseRecipe } from '../src/exercises.js';

const rules = (pool,size,kind='order') => ({pool,size,kind,start:null,rank:0});
const setup = (level=1) => changeLadder(defaultProject(),'level',level);
const tones = p => p.events.map(e=>midiOf(e.notes[0],p.settings));

test('small constrained spaces agree with independent exhaustive enumeration, including every rank',()=>{
  let cases=0;
  for (const kind of ['rise','order','return']) for (const size of [2,3,4]) {
    const pitches=[60,61,64,67,69];
    for (const jump of [0,2,4,12]) for (const fixed of [[],[1],[null,2],[0,0]]) {
      const expected=[];
      for(let word=0;word<5**size;word++) {
        const digits=word.toString(5).padStart(size,'0').split('').map(Number);
        if (kind==='order' && new Set(digits).size!==size) continue;
        if (digits.some((x,i)=>fixed[i]!=null && fixed[i]!==x)) continue;
        if (digits.slice(1).some((x,i)=>x===digits[i] || Math.abs(pitches[x]-pitches[digits[i]])>jump ||
            kind==='rise' && x<digits[i])) continue;
        expected.push(digits.join(''));
      }
      const space=phraseSpace(pitches,rules(5,size,kind),jump,fixed);
      assert.equal(space.total,expected.length);
      const all=rotate=>Array.from({length:space.total},(_,i)=>space.at(i+1,rotate).join(''));
      assert.deepEqual(all(false),expected);
      assert.deepEqual(all(true).sort(),expected);
      cases++;
    }
  }
  assert.equal(cases,144);
});

test('direct access to billions of phrases needs no list, including maximum rank',()=>{
  const notes=Array.from({length:10},(_,i)=>i+30);
  const space=phraseSpace(notes,rules(10,10,'return'),36);
  assert.equal(space.total,3874204890);
  assert.deepEqual(space.at(space.total),[9,8,9,8,9,8,9,8,9,8]);
  assert.throws(()=>space.at(0));assert.throws(()=>space.at(space.total+1));
  assert.equal(phraseSpace(notes,rules(10,10),36).total,3628800);
  assert.equal(phraseSpace(notes,rules(10,5,'rise'),36).total,252);
});

test('nine graded levels introduce a new pitch and preserve tempo, regular choices and seed',()=>{
  let p=setup(),previous=0;
  const settings=structuredClone(p.settings);
  for (let i=0;i<LEVELS.length;i++) {
    const {project,choices}=generateBuildUp(p,i?'harder':'next');
    assert.equal(levelNumber(project.practice.ladder),i+1);
    const plan=buildUpPlan(project);
    assert.ok(choices.total>previous);
    assert.equal(choices.rank,1);
    assert.equal(plan.current,1);
    assert.equal(tones(project).at(-1),plan.notes.at(-1).midi);
    assert.equal(project.events.length,LEVELS[i].size);
    assert.deepEqual(project.settings,settings);
    previous=choices.total; p=project;
  }
  assert.throws(()=>generateBuildUp(p,'harder'));
});

test('next, previous, direct rank, replay and wrap cover every order once at a fixed level',()=>{
  const initial=setup(3), seen=new Set();
  let current=initial;
  for(let i=1;i<=24;i++) {
    const {project,choices}=practiceGenerate(current);
    assert.deepEqual(choices,{rank:i,total:24});
    seen.add(tones(project).join());
    assert.deepEqual(practiceGenerate(project,{advanceSeed:false}).project,project);
    current=importProject(JSON.stringify(project));
  }
  assert.equal(seen.size,24);
  assert.deepEqual(practiceGenerate(current).project,practiceGenerate(initial).project);
  assert.deepEqual(generateBuildUp(current,'back').project,generateBuildUp(initial,23).project);
  current.events[0].duration++;
  assert.equal(buildUpPlan(current).current,0);
  assert.equal(practiceGenerate(current).choices.rank,1);
  assert.equal(applyExerciseRecipe(current,'scale-walk').practice.ladder,undefined);
});

test('reachable string pool, capo, pitch, fret window, leap and locked anchors stay binding',()=>{
  const p=setup(2);
  Object.assign(p.settings,{capo:1,lowPitch:58,highPitch:65,maxLeap:2,allowOpen:false});
  p.settings.practiceRanges[4]={min:3,max:7};
  p.practice.stringIds=['s4'];
  p.settings.highPitch=67;
  const {project:q,choices}=practiceGenerate(p);
  assert.equal(choices.total,4);
  assert.ok(q.events.every(e=>e.notes[0].stringId==='s4' && [3,5,6].includes(e.notes[0].fret)));
  q.events[0].locked=true;
  const locked=structuredClone(q.events[0]);
  const r=practiceGenerate(q).project;
  assert.deepEqual(r.events[0],locked);
  q.practice.stringIds=['s5'];
  const snapshot=structuredClone(q);
  assert.throws(()=>practiceGenerate(q),/Kept|different notes fit/);
  assert.deepEqual(q,snapshot);
  const tight=setup(2);tight.settings.maxLeap=0;
  assert.equal(buildUpPlan(tight).total,0);
  assert.throws(()=>practiceGenerate(tight),/larger jump/);
});

test('malformed rules fail before generation, Undo and saved data preserve nested choices',()=>{
  const p=setup(3), h=new History(p);
  for (const bad of [null,{},[],...Object.entries({size:11,pool:1,rank:-2,kind:'invent',start:128}).map(([k,v])=>({...p.practice.ladder,[k]:v}))]) {
    const q=structuredClone(p);q.practice.ladder=bad;
    assert.throws(()=>validateProject(q));assert.throws(()=>practiceGenerate(q));
  }
  const q=changeLadder(p,'start',21);
  assert.match(buildUpPlan(q).problem,/starting note/);
  h.commit(generateBuildUp(p,4).project);h.undo();
  assert.deepEqual(h.project,p);h.redo();
  assert.equal(h.project.practice.ladder.rank,4);
  const regular=changeLadder(h.project,'off');
  assert.equal(regular.practice.ladder,undefined);
  assert.deepEqual(regular.events,h.project.events);
});
