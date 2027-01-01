import { clone, midiOf, stringsOf } from './model.js';
import { levelNumber, buildUpPlan } from './build-up.js';
import { LEVELS } from './combinations.js';
import { passageEvents } from './focused-practice.js';
import { esc } from './ui.js';

// These are self-reported passes, not a measurement of performance or skill.
export const freshPracticeSession = () => ({ active:false, attempts:[], streak:0, passes:0, best:null, tempo:null, message:'' });
export function practiceIdentity(project, offset = 0) {
  const s = project.settings;
  // Alternate strokes follow the pattern index, even inside a passage.
  return JSON.stringify([s.tonic, s.keyMask, s.capo, stringsOf(s).map(string => string.open), s.meter,
    project.events.map((e, i) => {
      const stroke = e.picking === 'alternate' ? (offset + i) % 2 ? 'up' : 'down' : e.picking;
      const notes = [...e.notes].sort((a,b) => Number(a.stringId.slice(1)) - Number(b.stringId.slice(1)));
      return [e.kind, e.duration, notes.length && stroke, stroke === 'fingers' && notes.length ? e.fingers : '',
        notes.map(n => [n.stringId,n.fret,midiOf(n,s)])];
    })]);
}
export function practiceSessionStep(state, action, tempo) {
  if (!Number.isInteger(tempo) || tempo < 30 || tempo > 240) throw Error('Practice tempo must be 30–240 bpm.');
  const next = { ...state };
  if (action === 'start') return { ...freshPracticeSession(), active:true, tempo, message:'Listen once, play a full pass on your instrument, then check yourself.' };
  if (action === 'end') return { ...next, active:false, message:'' };
  if (!next.active) return next;
  if (tempo !== next.tempo) {
    next.tempo = tempo; next.streak = 0;
    next.message = 'Tempo changed. Build three clean passes at this speed.';
  }
  if (action === 'clean' || action === 'retry') next.attempts = [...state.attempts, { tempo, rating: action }];
  if (action === 'clean') {
    next.passes++; next.streak = Math.min(3,next.streak + 1);
    if (next.streak === 3) { next.best = Math.max(next.best ?? 0,tempo); next.message = 'Three clean passes. Stay here, or try a small speed increase.'; }
    else next.message = `${next.streak} of 3 clean passes at this speed. Keep the timing even and your movement relaxed.`;
  }
  if (action === 'retry') { next.streak=0; next.message='Slow down if needed. Repeat a full pass with clear notes and even timing.'; }
  return next;
}

export function practiceTiming(project) {
  const sounded = project.events.filter(e => e.notes.length);
  if (!sounded.length) return 'Make a pattern before starting a practice loop.';
  const durations = new Set(project.events.map(e => e.duration));
  const duration = durations.size === 1 ? [...durations][0] : null;
  const density = {24:'4 steps',32:'3 steps',48:'2 steps',96:'1 step',192:'1 step every 2 quarter-note beats'}[duration];
  const pace = density ? duration === 192 ? density : `${density} per quarter-note beat` : 'Mixed note lengths';
  const seconds = project.events.reduce((sum,e) => sum + e.duration,0) / 96 * 60 / project.settings.tempo;
  return `${pace} · ${Number(seconds.toFixed(1))} seconds per pass. A step can be a note, chord or rest.`;
}

export function createPracticeCoach({ project, range, changeTempo, finish, history }) {
  let session = freshPracticeSession(), signature = '', started, lastRated;
  function sync() {
    const p = project(), scope = range();
    const passage = { ...p, events: passageEvents(p, scope) };
    const identity = practiceIdentity(passage, scope.min - 1) + JSON.stringify(scope);
    if (signature && signature !== identity) session = freshPracticeSession();
    signature = identity;
    session = practiceSessionStep(session, 'sync', p.settings.tempo);
    return passage;
  }
  function nextChallenge() {
    const p = project(), rule = p.practice?.ladder;
    if (session.streak<3 || !rule || !rule.rank) return '';
    const level = levelNumber(rule);
    if (!level || level===LEVELS.length || !buildUpPlan(p).current) return '';
    return `<button id="coach-harder" data-ladder-action="harder">Try level ${level+1} →</button>`;
  }
  function content() {
    const p = sync(), tempo = p.settings.tempo;
    return `<p class="practice-timing">${esc(practiceTiming(p))}</p>${session.active ? `
      <p class="coach-check">Even timing · clear notes · relaxed movement</p>
      <div class="coach-progress" role="group" aria-label="${session.streak} of 3 clean passes">${[1,2,3].map(n=>`<span class="${n<=session.streak?'complete':''}" aria-hidden="true">${n<=session.streak?'✓':n}</span>`).join('')}<span>at ${tempo} bpm</span></div>
      <p class="coach-status" role="status">${esc(session.message)}</p>
      <div class="coach-actions">
        <button id="coach-clean" data-coach="clean">Clean pass</button>
        <button id="coach-retry" data-coach="retry">Needs work</button>
        ${session.streak>=3 && tempo<240 ? `<button id="coach-faster" data-coach="faster">Try ${Math.min(240,tempo+5)} bpm →</button>` : ''}
        ${nextChallenge()}
        ${tempo>30 ? '<button id="coach-slower" data-coach="slower">Slower −5 bpm</button>' : ''}
      </div>
      <small>${session.passes} clean · ${session.attempts.length - session.passes} marked “Needs work”${session.best?` · three-pass best ${session.best} bpm`:''}</small>`
      : `<p>Play the passage on your instrument and rate each pass. Try three clean passes before speeding up.</p>
         ${lastRated ? '<p role="status">Passage changed. You can still save the last self-check before starting another.</p>' : ''}`}
      <div class="coach-actions">
        ${!session.active ? `<button id="coach-start" data-coach="start" ${p.events.some(e=>e.notes.length)?'':'disabled'}>Start self-check</button>` : ''}
        ${lastRated ? `<button class="primary" id="coach-finish" data-coach="finish">${session.active ? 'Finish & save…' : 'Save last check…'}</button>` : ''}
        ${session.active || lastRated ? `<button id="coach-end" data-coach="end">${lastRated ? 'Discard' : 'End session'}</button>` : ''}
        <button id="coach-history" data-coach="history">Practice history</button>
      </div>
      <p class="coach-disclaimer">You judge each pass. Self-checks use your ratings. Save before reloading.</p>`;
  }
  function summary() {
    return 'Check your progress' + (session.active ? ' · session active' : lastRated ? ' · unsaved' : ' & history');
  }
  function update(focus) {
    const node = document.getElementById('practice-coach-body');
    if (!node) return;
    node.innerHTML = content();
    document.querySelector('#practice-coach > summary').textContent = summary();
    if (focus?.startsWith('coach-')) {
      const fallback = session.active ? 'coach-clean' : 'coach-start';
      (document.getElementById(focus) ?? document.getElementById(fallback))?.focus({ preventScroll: true });
    }
  }
  function reset() {
    session = freshPracticeSession();
    lastRated = null;
  }
  document.addEventListener('click', event => {
    const action = event.target.closest?.('[data-coach]')?.dataset.coach;
    if (!action) return;
    const focus = document.activeElement?.id;
    const { settings: { tempo } } = sync();
    if (action === 'history') return history();
    if (action === 'finish' && lastRated) {
      const draft = lastRated;
      return finish(draft, () => {
        if (lastRated !== draft) return;
        reset();
        update('coach-history');
      });
    }
    if (action === 'start' || action === 'end') {
      if (lastRated && !window.confirm('Discard this unsaved self-check? Your pattern will stay unchanged.')) return;
      reset();
      if (action === 'start') {
        started = { tempo, time: performance.now() };
        session = practiceSessionStep(session, 'start', tempo);
      }
    } else if (action === 'faster' && session.active && session.streak >= 3) {
      changeTempo(Math.min(240, tempo + 5));
    } else if (action === 'slower' && session.active) {
      changeTempo(Math.max(30, tempo - 5));
    } else if (session.active && (action === 'clean' || action === 'retry')) {
      session = practiceSessionStep(session, action, tempo);
      // A new pattern resets the live streak, but keep the last rated version
      // available until the player explicitly discards, saves or starts again.
      lastRated = {
        project: clone(project()), range: range(), session: { ...session, startTempo: started.tempo },
        elapsedSeconds: Math.round((performance.now() - started.time) / 1000), finishedAt: Date.now(),
      };
    }
    update(focus);
  });
  return { view() {
    const body = content();
    return `<details id="practice-coach" class="practice-coach"><summary>${summary()}</summary><div id="practice-coach-body">${body}</div></details>`;
  } };
}
