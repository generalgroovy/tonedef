import { midiOf, namedNotes, stringNumber, stringsOf } from './model.js';
import { pretty, spellPitch } from './theory.js';
import { esc } from './ui.js';
import { noteInput } from './note-input.js';
import { comparePitch, hzFor, MIN_HZ, MAX_HZ } from './pitch.js';

const locationOf = (number, fret, capo) =>
  `String ${number} · ${fret === capo ? (capo ? 'capo ' + capo : 'open') : 'fret ' + fret}`;

// Keep pitch checking separate from project edits and player-rated sessions.
// Each string in a chord is one target. Silence has no pitch to compare.
export function noteLists(project, range, lesson) {
  const {events, settings:s} = project;
  const lists = [];
  const target = ({stringId, fret}, step, spelling) => {
    const midi = midiOf({stringId, fret}, s);
    return {midi, step, name:pretty(spelling || spellPitch(midi,s)),
      place:locationOf(stringNumber(s,stringId), fret, s.capo)};
  };
  if (lesson) {
    const position = stringsOf(s).map(string => ({stringId:string.id, fret:lesson.midi-string.open}))
      .filter(n => n.fret === s.capo || (n.fret >= Math.max(s.fretMin,s.capo) && n.fret <= s.fretMax))
      .sort((a,b) => a.fret-b.fret);
    const match = position.find(n => n.stringId === lesson.stringId) || position[0];
    if (match) lists.push({title:'Lesson note', notes:[target(match)], start:0});
  }
  const notes = [];
  const first = range?.min ?? 1, last = range?.max ?? events.length;
  for (let i=first-1; i<last; i++) {
    for (const n of namedNotes(events[i],s)) notes.push(target(n,i+1,n.name));
  }
  const selected = events.findIndex(e => e.id === project.selectedId) + 1;
  if (notes.length) lists.push({title:first === 1 && last === events.length ? 'Your pattern' : 'Your passage',
    notes, start:Math.max(0,notes.findIndex(t => t.step === selected))});
  lists.push({title:s.capo ? 'Strings at capo' : 'Open strings', start:0,
    notes:stringsOf(s).reverse().map(string=>target({stringId:string.id, fret:s.capo}))});
  return lists;
}

export function checkNote({project, range, lesson, openModal, play, silence}) {
  const lists = noteLists(project, range, lesson);
  const s = project.settings;
  const dialog = openModal(`<section id="note-check"><h2>Check a note</h2>
    <label class="note-choice">Play from<select id="check-list">${lists.map((l,i) =>
      `<option value="${i}">${l.title}</option>`).join('')}</select></label>
    <div class="note-target">
      <button id="check-prev" aria-label="Previous note">←</button>
      <div id="check-target" role="status" aria-atomic="true"></div>
      <button id="check-next" aria-label="Next note">→</button>
    </div>
    <label class="note-choice" id="check-position">Note<select id="check-index"></select></label>
    <div class="check-actions">
      <button class="primary" id="check-play" ${s.volume===0?'disabled':''}>${s.volume===0?'Sound muted':'Hear note'}</button>
      <button id="check-mic">Use microphone</button>
    </div>
    <div class="pitch-reading">
      <div id="check-meter" aria-hidden="true" hidden>
        <div class="pitch-track"><i></i></div><div class="pitch-key"><span>Low</span><span>Match</span><span>High</span></div>
      </div>
      <p id="check-result" role="status" aria-atomic="true"></p><small id="check-precision"></small>
    </div>
    <label id="check-hands-free" hidden><input type="checkbox" id="check-follow"> Move on when I match</label>
    <p class="check-privacy">The microphone is optional. Sound stays on this device. Nothing is recorded or sent. Listening stops when you close this window or after 3 minutes.</p>
    <details><summary>How to play</summary>
      <p>Listen first. Play just the string shown and let it ring. For a chord, try each string in turn. Use the arrows to go at your own pace.</p>
      <p>With the microphone on, the line shows whether you sound below or above the target. A steady pitch within 15 cents counts as a match. One fret is 100 cents.</p>
      <p>Repeat notes need a short silence between them. Background noise and other strings can confuse the estimate. Hearing a reference stops the microphone.</p>
    </details></section>`);
  const el = id => dialog.querySelector('#check-' + id);
  const panel = dialog.querySelector('#note-check');
  const visible = () => panel.isConnected && dialog.open && !document.hidden;
  let list, index, mode = 'off', steady = 0, release = false, quiet = 0, unclear = 0;
  const current = () => list.notes[index];
  const canCheck = () => hzFor(current().midi) >= MIN_HZ && hzFor(current().midi) <= MAX_HZ;
  function setText(id, text) {
    if (el(id).textContent !== text) el(id).textContent = text;
  }
  function status(message) {
    el('meter').hidden = true;
    setText('precision','');
    setText('result', message);
    delete panel.dataset.pitch;
  }
  function show(message) {
    const focused = document.activeElement;
    const t = current();
    if (mode !== 'off' && !canCheck()) return input.stop();
    input.reset();
    steady = quiet = unclear = 0;
    release = false;
    el('index').value = index;
    el('target').innerHTML = `<strong>${esc(t.name)}</strong><span>${t.place}</span>`;
    el('prev').disabled = index === 0;
    el('next').disabled = index === list.notes.length - 1;
    el('mic').disabled = mode === 'off' && !canCheck();
    if (focused?.disabled && panel.contains(focused)) {
      (list.notes.length > 1 ? el('index') : el('list')).focus({preventScroll:true});
    }
    el('hands-free').hidden = mode !== 'on' || list.notes.length < 2;
    const hint = !canCheck() ? 'Outside the microphone range. Try this note by ear.'
      : mode === 'on' ? 'Listening. Play one note and let it ring.'
      : mode === 'waiting' ? 'Waiting for microphone permission…'
      : 'Try the note on your instrument. Compare by ear or check with the microphone.';
    status(message || hint);
  }
  const input = noteInput({
    visible,
    state(next, message) {
      mode = next;
      if (!panel.isConnected) return;
      panel.dataset.mode = mode;
      setText('mic', mode === 'on' ? 'Stop listening' : mode === 'waiting' ? 'Cancel' : 'Use microphone');
      show(message);
    },
    reading(hz, signal) {
      const silent = signal === 'quiet';
      if (!canCheck()) return;
      if (release) {
        quiet = silent ? quiet+1 : 0;
        if (quiet >= 2) { release = false; status('Play the note again.'); }
        return;
      }
      unclear = signal === 'unclear' ? unclear+1 : 0;
      quiet = silent ? quiet+1 : 0;
      if (!hz) {
        steady = 0;
        if (quiet === 12) status('Very quiet. Play one string closer to the microphone.');
        else if (unclear === 7) status('I hear sound but no steady note. Quiet the other strings and try again.');
        else if (!silent && panel.dataset.pitch) status('Listening. Let one note ring.');
        return;
      }
      const t = current();
      const { result, midi, cents } = comparePitch(hz, t.midi);
      panel.dataset.pitch = result;
      el('meter').hidden = false;
      el('meter').style.setProperty('--reading', Math.max(-48,Math.min(48,cents)) + '%');
      const heard = pretty(spellPitch(midi,s));
      const feedback = result === 'match' ? 'Match' : result === 'low' ? 'Below' : 'Above';
      const gap = Math.abs(midi - t.midi);
      const hint = gap===12 ? 'One octave away. Check the string.'
        : gap===1 ? 'One fret away. Check the fret and string.'
        : gap===0 ? 'Close. Let the note ring.' : 'Check the string and fret.';
      setText('result', result==='match' ? `Match · ${heard} sounds right` : `${feedback} · ${heard} heard. ${hint}`);
      setText('precision', `${hz.toFixed(1)} Hz · ${cents>0?'+':''}${cents} cents`);
      steady = result === 'match' && el('follow').checked ? steady+1 : 0;
      if (steady < 5) return;
      if (index === list.notes.length-1) {
        input.stop('Last note matched. Microphone off.');
        return;
      }
      index++;
      show('Matched. Now try ' + current().name + '.');
      if (current().midi === t.midi) {
        release = true;
        status('Matched. Let the string go quiet, then play it again.');
      }
    },
  });
  function choose() {
    list = lists[Number(el('list').value)];
    index = list.start;
    el('index').innerHTML = list.notes.map((note,i) => {
      const prefix = note.step ? 'Step ' + note.step + ' · ' : '';
      return `<option value="${i}">${i+1} / ${list.notes.length} · ${prefix}${esc(note.name)}</option>`;
    }).join('');
    el('position').hidden = list.notes.length === 1;
    show();
  }
  function move(i) {
    silence();
    index = i;
    show();
  }
  el('list').onchange = () => { silence(); choose(); };
  el('index').onchange = () => move(Number(el('index').value));
  el('prev').onclick = () => move(index-1);
  el('next').onclick = () => move(index+1);
  el('play').onclick = () => {
    input.stop();
    silence();
    status('Listen, then try it yourself.');
    play(current().midi).catch(() => { if (visible()) status('Could not play the note. Try again.'); });
  };
  el('mic').onclick = () => {
    if (mode !== 'off') input.stop('Microphone off.');
    else { silence(); input.start(); }
  };
  const cancel = () => { input.stop('Microphone off.'); silence(); };
  const hide = () => { if (document.hidden) cancel(); };
  window.addEventListener('pagehide',cancel);
  document.addEventListener('visibilitychange',hide);
  dialog.addEventListener('cancel',cancel,{once:true});
  dialog.addEventListener('close', () => {
    cancel();
    window.removeEventListener('pagehide',cancel);
    document.removeEventListener('visibilitychange',hide);
    dialog.removeEventListener('cancel',cancel);
  }, {once:true});
  panel.dataset.mode = mode;
  choose();
}
