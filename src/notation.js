import { MAX_EVENTS, PPQ } from './model.js';
import { esc } from './ui.js';
import { LENGTHS, pulseGuide, scorePlan, rhythmEdit, stepWords } from './score.js';
import { staffLayout } from './staff.js';
import { registerScorePrinter } from './print-score.js';

const plans = new WeakMap();
let showTab = false, showWords = false;

function lengthLabel(ticks) {
  const name = LENGTHS.find(([n]) => ticks === n);
  return name ? name[1] + (ticks <= PPQ ? ' beat' : ' beats') : ticks + ' ticks';
}

function pitchText(e) {
  return e.pitches.map(p => p.name).join(' · ') || 'Rest';
}

function tabText(e) {
  return showTab && e.tab.length ? ' · ' + e.tab.map(n => `String ${n.string}, fret ${n.fret}`).join(' · ') : '';
}

function address(e) {
  const offset = e.offset ? ` + ${e.offset} ticks` : '';
  return `Step ${e.index + 1} · Bar ${e.bar} · Pulse ${e.pulse}${offset}`;
}

function statusText(e, outside) {
  return (e.locked ? ' · kept' : '') + (outside ? ' · outside passage' : '');
}

function staffLabel(e, outside) {
  return `${address(e)} · ${pitchText(e)}${tabText(e)} · ${lengthLabel(e.duration)}${statusText(e, outside)}`;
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

function paper(plan, selected, range) {
  const layout = showWords ? null : staffLayout(plan, { tab: showTab });
  const buttons = plan.events.map((e, i) => {
    const outside = range && (i + 1 < range.min || i + 1 > range.max);
    const attrs = `id="score-step-${i}" class="score-step${outside?' score-outside':''}"
      data-score-id="${esc(e.id)}" data-step-jump="${i}" aria-pressed="${e === selected}"
      tabindex="${e === (selected ?? plan.events[0]) ? 0 : -1}"`;
    if (showWords) {
      const { when, action, positions, timing } = stepWords(e, plan);
      return `<li><button ${attrs}><span>Step ${i + 1}</span><b>${when}${statusText(e, outside)}</b>
        <em>${action} · ${timing}</em>${positions.map(s => `<small>${esc(s)}</small>`).join('')}</button></li>`;
    }
    const span = layout.spans[i];
    return `<button ${attrs} aria-label="${esc(staffLabel(e, outside))}" style="left:${span.left}px;width:${span.width}px">
      <span>${i+1}</span></button>`;
  }).join('');
  if (showWords) return `<ol class="score-words" role="list">${buttons}</ol>`;
  const { width, sticky, svg } = layout;
  return `<div class="score-sheet" style="width:${width}px">
    ${sticky ? `<div class="score-sticky">${sticky}</div>` : ''}${svg}${buttons}</div>`;
}

function scoreView(project, range, plan) {
  const count = plan.events.length;
  if (!count) return '<p>Add a note or make a pattern to see it on the staff.</p>';
  const selected = plan.events.find(e => e.id === project.selectedId);
  const passage = range && (range.min > 1 || range.max < count);
  const capo = project.settings.capo;
  return `<div class="score-tools">
      <p class="score-intro">${plan.bass ? 'Bass clef' : 'Treble clef'} · ${plan.meter}</p>
      <button id="score-tab" aria-pressed="${showTab && !showWords}" aria-controls="score-music">Tab</button>
      <button id="score-words" aria-pressed="${showWords}" aria-controls="score-music">Words</button>
      <button id="score-print" aria-expanded="false" aria-controls="score-print-options">Print / PDF</button>
    </div>
    <div id="score-print-options" hidden>
      <label>What to print<select id="score-print-range">
        <option value="all">Whole pattern</option>
        ${passage ? `<option value="passage" selected>Passage · steps ${range.min}–${range.max}</option>` : ''}
        <option value="step" ${selected ? '' : 'disabled'}>Selected step${selected ? ' ' + (selected.index + 1) : ''}</option>
      </select></label>
      <label>Layout<select id="score-print-layout">
        <option value="music">Sheet music</option>
        <option value="words" ${showWords ? 'selected' : ''}>Steps in words</option>
      </select></label>
      <label id="score-print-tab-label" ${showWords ? 'hidden' : ''}><input id="score-print-tab" type="checkbox" checked> Include tab</label>
      <button id="score-print-run" class="primary">Print or save PDF</button>
      <p>To save a copy, choose Save as PDF in the print window if available.</p>
    </div>
    <div id="score-music" class="score-scroll" role="group" aria-label="Full pattern, choose a step to edit it">
      ${paper(plan, selected, range)}
    </div>
    <div id="score-edit">${controls(selected, count)}</div>
    <p id="score-words-key" ${showWords ? '' : 'hidden'}>${pulseGuide(plan)} String 1 is at the top. Choose a step to edit its length.</p>
    <p id="score-tab-key" ${showTab && !showWords ? '' : 'hidden'}>Top line is string 1. Play the numbered frets${capo ? `, counting from the nut. Capo at fret ${capo}` : '. 0 means open'}. Keep holding notes in parentheses.</p>
    ${plan.parts.some(p => p.custom) ? '<p>Lengths marked “t” use exact ticks in place of a music symbol. A quarter note lasts 96 ticks.</p>' : ''}
    <details class="score-help" id="score-help"><summary>How to read and edit</summary>
      <p>Read left to right. The steps at the top match your pattern cards. Notes above each other sound together. A curved tie holds a note across two lengths. A rest means silence. A 3 over notes means three fit in the time of two. A single triplet shows 3:2.</p>
      <p>Tab shows each string with its tuning on the left. Fret numbers match the board, even with a capo. A blank column is a rest. Keep holding frets in parentheses.</p>
      <p>The small 8 under the clef means the music sounds one octave lower than written. Note names show what you hear. Bar and pulse count from the start of the full pattern.</p>
      <p>Split repeats the step in the same amount of time. Add rest inserts silence of the same length after it. Alternate picking follows step numbers, so inserting one step reverses later alternate strokes. Use Undo to go back. Arrow keys move between steps. Press Enter to choose one.</p>
    </details>`;
}

// Scroll just this staff. Scrolling the whole document at each attack would
// pull the player away from the fretboard on a phone.
function reveal(step) {
  const track = step?.closest('.score-scroll');
  if (!track?.clientWidth) return;
  if (step.closest('.score-words')) {
    const item = step.getBoundingClientRect(), box = track.getBoundingClientRect();
    if (item.top < box.top || item.bottom > box.bottom)
      track.scrollTop += item.top - box.top - Math.max(0, box.height - item.height) / 2;
    return;
  }
  const left = track.querySelector('.score-sticky')?.offsetWidth ?? 0;
  if (step.offsetLeft < track.scrollLeft + left || step.offsetLeft + step.offsetWidth > track.scrollLeft + track.clientWidth)
    track.scrollLeft = Math.max(0, step.offsetLeft - left - Math.max(0, track.clientWidth - left - step.offsetWidth) / 2);
}

// Selection in Practice can change many times between edits. Keep the
// (potentially large) SVG, tab, scroll area and focused step intact.
export function syncScoreSelection(project) {
  const panel = document.getElementById('pattern-notation');
  const plan = plans.get(panel);
  if (!panel?.open || !plan?.events.length) return;
  plan.pendingSelection = false;
  const selected = plan.events.find(e => e.id === project.selectedId);
  panel.querySelector('.score-step[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
  panel.querySelector('.score-step[tabindex="0"]')?.setAttribute('tabindex', '-1');
  const step = panel.querySelector('#score-step-' + (selected?.index ?? 0));
  step.tabIndex = 0;
  step.setAttribute('aria-pressed', String(!!selected));
  const option = panel.querySelector('#score-print-range option[value="step"]');
  option.disabled = !selected;
  option.textContent = 'Selected step' + (selected ? ' ' + (selected.index + 1) : '');
  const edit = panel.querySelector('#score-edit');
  const focused = edit.contains(document.activeElement) ? document.activeElement.id : '';
  edit.innerHTML = controls(selected, plan.events.length);
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
  reveal(step);
}

// Keeping or releasing a step changes no music. A folded panel can retain
// its rendered staff, so update the label now and defer its controls.
export function syncScoreLock(project, index) {
  const panel = document.getElementById('pattern-notation');
  const plan = plans.get(panel), event = plan?.events[index];
  if (!event || event.id !== project.events[index]?.id) return;
  event.locked = project.events[index].locked;
  const step = panel.querySelector('#score-step-' + index);
  const outside = step.classList.contains('score-outside');
  if (step.hasAttribute('aria-label')) step.setAttribute('aria-label', staffLabel(event, outside));
  else step.querySelector('b').textContent = stepWords(event, plan).when + statusText(event, outside);
  if (panel.open) syncScoreSelection(project);
  else plan.pendingSelection = true;
}

export function followScore(id) {
  const root = document.getElementById('pattern-notation');
  if (!root?.open) return;
  root.querySelector('.score-playing')?.classList.remove('score-playing');
  const step = id ? root.querySelector(`[data-score-id="${CSS.escape(id)}"]`) : null;
  step?.classList.add('score-playing');
  reveal(step ?? root.querySelector('.score-step[aria-pressed="true"]'));
}

export function mountNotation({ project, commit, notify, open, range }) {
  const panel = document.querySelector('.timeline-panel');
  if (!panel) return;
  const details = document.createElement('details');
  details.id = 'pattern-notation';
  registerScorePrinter(details, project, range);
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
    if (details.children.length === 1) {
      const current = project(), plan = scorePlan(current);
      plans.set(details, plan);
      details.insertAdjacentHTML('beforeend', scoreView(current, range, plan));
    } else if (plans.get(details)?.pendingSelection ||
               details.querySelector('.score-step[aria-pressed="true"]')?.dataset.scoreId !== project().selectedId) {
      syncScoreSelection(project());
    }
    const playing = document.querySelector('.event-card.playing');
    followScore(playing?.dataset.event);
  }
  details.open = open;
  if (open) draw();
  details.ontoggle = () => {
    if (!details.isConnected) return;
    dock?.querySelector('#score-toggle')?.setAttribute('aria-expanded', String(details.open));
    draw();
    if (details.open && document.activeElement === details.querySelector('summary') &&
        viewport?.classList.contains('simple-panel') && getComputedStyle(viewport).overflowY === 'visible') {
      details.querySelector('.score-tools').scrollIntoView({block:'nearest'});
    }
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
    if (event.target.id === 'score-print-layout')
      details.querySelector('#score-print-tab-label').hidden = event.target.value === 'words';
  };
  details.onclick = event => {
    if (document.body.classList.contains('recalling-hidden')) return;
    if (event.target.id === 'score-tab' || event.target.id === 'score-words') {
      const plan = plans.get(details), current = project();
      const selected = plan.events.find(e => e.id === current.selectedId);
      if (event.target.id === 'score-words') showWords = !showWords;
      else { showTab = showWords || !showTab; showWords = false; }
      details.querySelector('#score-tab').setAttribute('aria-pressed', String(showTab && !showWords));
      details.querySelector('#score-words').setAttribute('aria-pressed', String(showWords));
      details.querySelector('#score-print-layout').value = showWords ? 'words' : 'music';
      details.querySelector('#score-print-tab-label').hidden = showWords;
      details.querySelector('#score-tab-key').hidden = !showTab || showWords;
      details.querySelector('#score-words-key').hidden = !showWords;
      details.querySelector('#score-music').innerHTML = paper(plan, selected, range);
      draw();
      return;
    }
    if (event.target.id === 'score-print') {
      const options = details.querySelector('#score-print-options');
      options.hidden = !options.hidden;
      event.target.setAttribute('aria-expanded', String(!options.hidden));
      return;
    }
    if (event.target.id === 'score-print-run') {
      try { window.print(); }
      catch { notify('Printing is unavailable in this browser.', true); }
      return;
    }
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
    const keys = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: steps.length - 1 };
    if (showWords) Object.assign(keys, { ArrowDown: index + 1, ArrowUp: index - 1 });
    const position = keys[event.key];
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
