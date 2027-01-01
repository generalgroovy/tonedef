import { MAX_EVENTS, PPQ } from './model.js';
import { esc } from './ui.js';
import { LENGTHS, scorePlan, rhythmEdit } from './score.js';
import { staffLayout } from './staff.js';

function lengthLabel(ticks) {
  const name = LENGTHS.find(([n]) => ticks === n);
  return name ? name[1] + (ticks <= PPQ ? ' beat' : ' beats') : ticks + ' ticks';
}

function pitchText(e) {
  return e.pitches.map(p => p.name).join(' · ') || 'Rest';
}

function address(e) {
  const offset = e.offset ? ` + ${e.offset} ticks` : '';
  return `Step ${e.index + 1} · Bar ${e.bar} · Pulse ${e.pulse}${offset}`;
}

function controls(e, count) {
  if (!e) return '<p>Choose a step on the staff to change its rhythm.</p>';
  const locked = e.locked ? 'disabled' : '';
  const choices = LENGTHS.map(([n, name]) =>
    `<option value="${n}" ${e.duration === n ? 'selected' : ''}>${name}</option>`);
  if (!LENGTHS.some(([n]) => e.duration === n))
    choices.push(`<option selected value="${e.duration}">${e.duration} ticks</option>`);
  const allow = n => !e.locked && count + n - 1 <= MAX_EVENTS && e.duration % n === 0;
  return `<div class="score-control-strip"><p class="score-readout" role="status">${address(e)}<br>
      <strong>${esc(pitchText(e))}</strong> · ${lengthLabel(e.duration)}${e.locked ? ' · Release this step to edit it.' : ''}</p>
    <div class="score-actions">
      <label>Length in quarter beats<select id="score-length" ${locked}>${choices.join('')}</select></label>
      <div class="score-buttons">
        <button id="score-two" data-rhythm="two" ${allow(2)?'':'disabled'}>Split in 2</button>
        <button id="score-three" data-rhythm="three" ${allow(3)?'':'disabled'}>Split in 3</button>
        <button id="score-rest" data-rhythm="rest" ${e.locked || count >= MAX_EVENTS ? 'disabled' : ''}>Add rest</button>
      </div>
    </div></div>`;
}

function scoreView(project, range) {
  const plan = scorePlan(project);
  if (!plan.events.length) return '<p>Add a note or make a pattern to see it on the staff.</p>';
  const { width, svg, spans } = staffLayout(plan);
  const selected = plan.events.find(e => e.id === project.selectedId);
  const buttons = plan.events.map((e, i) => {
    const span = spans[i];
    const outside = range && (i + 1 < range.min || i + 1 > range.max);
    const label = `${address(e)} · ${pitchText(e)} · ${lengthLabel(e.duration)}${e.locked ? ' · kept' : ''}${outside ? ' · outside passage' : ''}`;
    return `<button id="score-step-${i}" class="score-step${outside?' score-outside':''}"
      data-score-id="${esc(e.id)}" data-step-jump="${i}" aria-label="${esc(label)}" aria-pressed="${e === selected}"
      tabindex="${e === (selected ?? plan.events[0]) ? 0 : -1}" style="left:${span.left}px;width:${span.width}px">
      <span>${i+1}</span></button>`;
  }).join('');
  return `<p class="score-intro">${plan.bass ? 'Bass clef' : 'Treble clef'} · ${plan.meter} · Tap a step to edit it.</p>
    <div class="score-scroll" role="group" aria-label="Full pattern in staff notation">
      <div class="score-sheet" style="width:${width}px">${svg}${buttons}</div>
    </div>
    ${controls(selected, plan.events.length)}
    ${plan.parts.some(p => p.custom) ? '<p>Lengths marked “t” use exact ticks in place of a music symbol. A quarter note lasts 96 ticks.</p>' : ''}
    <details class="score-help" id="score-help"><summary>How to read and edit</summary>
      <p>Read left to right. The numbers match your pattern cards. Notes above each other sound together. A curved tie holds a note across two lengths. A rest means silence. A 3 over a group means three equal parts fit in the time of two.</p>
      <p>The small 8 under the clef means the music sounds one octave lower than written. Note names show what you hear. Bar and pulse count from the start of the full pattern.</p>
      <p>Split repeats the step in the same amount of time. Add rest inserts silence of the same length after it. Alternate picking follows step numbers, so inserting one step reverses later alternate strokes. Use Undo to go back. Arrow keys move between steps. Press Enter to choose one.</p>
    </details>`;
}

// Scroll just this staff. Scrolling the whole document at each attack would
// pull the player away from the fretboard on a phone.
function reveal(step) {
  const track = step?.closest('.score-scroll');
  if (!track?.clientWidth) return;
  if (step.offsetLeft < track.scrollLeft || step.offsetLeft + step.offsetWidth > track.scrollLeft + track.clientWidth)
    track.scrollLeft = Math.max(0, step.offsetLeft - Math.max(0, track.clientWidth - step.offsetWidth) / 2);
}

export function followScore(id) {
  const root = document.getElementById('pattern-notation');
  if (!root?.open) return;
  root.querySelector('.score-playing')?.classList.remove('score-playing');
  const step = id ? root.querySelector(`[data-score-id="${CSS.escape(id)}"]`) : null;
  step?.classList.add('score-playing');
  reveal(step ?? root.querySelector('[aria-pressed="true"]'));
}

export function mountNotation({ project, commit, notify, open, range }) {
  const panel = document.querySelector('.timeline-panel');
  if (!panel) return;
  const details = document.createElement('details');
  details.id = 'pattern-notation';
  details.innerHTML = '<summary id="score-summary">Sheet music & rhythm</summary>';
  panel.insertBefore(details, panel.querySelector('#pattern-info'));
  const dock = panel.closest('.dock-panel');
  const viewport = dock?.querySelector('.dock-body') ?? panel.closest('.simple-panel');
  // The compact Studio panel sometimes shows only one row of cards. Put
  // the same action in its header so it is reachable without a scroll.
  const toolbar = dock?.querySelector('.pattern-toolbar .button-row');
  if (toolbar) {
    const toggle = document.createElement('button');
    toggle.id = 'score-toggle';
    toggle.setAttribute('aria-controls', details.id);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = 'Sheet music';
    toggle.onclick = () => { details.open = !details.open; };
    toolbar.append(toggle);
  }
  function draw() {
    if (!details.isConnected || !details.open) return;
    if (details.children.length === 1) details.insertAdjacentHTML('beforeend', scoreView(project(), range));
    const playing = document.querySelector('.event-card.playing');
    followScore(playing?.dataset.event);
  }
  details.open = open;
  if (open) draw();
  details.ontoggle = () => {
    if (!details.isConnected) return;
    dock?.querySelector('#score-toggle')?.setAttribute('aria-expanded', String(details.open));
    draw();
    if (viewport && getComputedStyle(viewport).overflowY !== 'visible') {
      if (details.open) {
        viewport.scrollTop += details.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 2;
      } else viewport.scrollTop = 0;
    }
  };
  function edit(action, ticks) {
    try {
      const result = rhythmEdit(project(), action, ticks, range);
      commit(result.project, '', result.range);
    } catch (error) {
      notify(error.message, true);
    }
  }
  details.onchange = event => {
    if (event.target.id === 'score-length') edit('length', Number(event.target.value));
  };
  details.onclick = event => {
    const button = event.target.closest('button[data-rhythm]');
    if (!button) return;
    edit(button.dataset.rhythm);
    if (document.getElementById(button.id)?.disabled)
      document.getElementById('score-length')?.focus({ preventScroll: true });
  };
  details.onkeydown = event => {
    if (!event.target.classList.contains('score-step')) return;
    const steps = details.querySelectorAll('.score-step');
    const index = Number(event.target.dataset.stepJump);
    const position = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: steps.length - 1 }[event.key];
    if (position === undefined) return;
    event.preventDefault();
    const target = steps[position];
    if (target) {
      event.target.tabIndex = -1;
      target.tabIndex = 0;
      target.focus({ preventScroll: true });
      reveal(target);
    }
  };
}
