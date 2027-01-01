import { reachWarning, stepOptions, suggestFingering } from './fingering.js';
import { fingerChange, handGuide, heldSpan } from './hand.js';
import { profileControls, setupProfile } from './hand-profile.js';
import { passageLabel } from './focused-practice.js';
import { stringNumber, namedNotes } from './model.js';
import { pretty } from './theory.js';
import { esc } from './ui.js';

const names = ['', 'Index', 'Middle', 'Ring', 'Little'];
const pitchName = note => esc(pretty(note.name));

// Text instructions contain the same information as the diagram. Follow
// the main neck's string numbering and mirror only the fret axis.
function diagram(step, event, s, keep) {
  const low = step.fingers[0].fret;
  const columns = Math.max(3, step.fingers.at(-1).fret - low + 1);
  const start = Math.max(s.capo + 1, Math.min(low, s.fretCount - columns + 1));
  const frets = Array.from({ length: columns }, (_, i) => start + i).filter(f => f <= s.fretCount);
  if (s.leftHanded) frets.reverse();
  const cell = (x, y, cls, label = '', span = 1) =>
    `<span class="${cls}" style="grid-column:${x};grid-row:${y}/span ${span}">${label}</span>`;
  const pieces = [cell(1, 1, 'hand-axis', 'Fret')];
  frets.forEach((f, x) => pieces.push(cell(x + 2, 1, 'hand-axis', f)));
  for (let n = 1; n <= s.stringCount; n++) {
    const note = event.notes.find(note => stringNumber(s, note.stringId) === n);
    const mark = !note ? '×' : note.fret === s.capo ? '○' : '';
    pieces.push(cell(1, n + 1, 'hand-string', `S${n} ${mark}`));
    for (let x = 0; x < frets.length; x++) pieces.push(cell(x + 2, n + 1, 'hand-wire'));
  }
  for (const { fret, strings } of step.fingers) {
    if (strings.length === 1) continue;
    const top = stringNumber(s, strings.at(-1)), bottom = stringNumber(s, strings[0]);
    pieces.push(cell(frets.indexOf(fret) + 2, top + 1, 'hand-bar', '', bottom - top + 1));
  }
  for (const { fret, strings, finger } of step.fingers)
    for (const id of strings) pieces.push(cell(frets.indexOf(fret) + 2, stringNumber(s, id) + 1,
      keep.includes(finger) ? 'hand-dot hand-stays' : 'hand-dot', finger));
  return `<div class="hand-board" style="--columns:${frets.length}" aria-hidden="true">${pieces.join('')}</div>`;
}

function fingerNames(ids) {
  const words = ids.map(id => names[id].toLowerCase());
  return words.length === 1 ? words[0] + ' finger' : words.slice(0, -1).join(', ') + ' and ' + words.at(-1) + ' fingers';
}

// Give one short cue first. More than one action can be opened to see the
// exact strings and frets without duplicating a second diagram.
function transition(previous, step, number, s, change) {
  if (!change) return '';
  const { keep, move, lift, place } = change;
  const position = (from, finger) => {
    const { strings, fret } = from.fingers.find(g => g.finger === finger);
    const first = stringNumber(s, strings[0]);
    const area = strings.length === 1 ? `string ${first}` : `a barre across strings ${first} to ${stringNumber(s, strings.at(-1))}`;
    return `${area} at fret ${fret}`;
  };
  if (!step.fingers.length) return '<p class="hand-cue">Release the fretted notes.</p>';
  const actions = [
    ...lift.map(f => `Lift your ${fingerNames([f])} from ${position(previous, f)}.`),
    ...move.map(f => `Move your ${fingerNames([f])} from ${position(previous, f)} to ${position(step, f)}.`),
    ...place.map(f => `Place your ${fingerNames([f])} on ${position(step, f)}.`),
  ];
  let cue;
  if (keep.length) cue = `Keep your ${fingerNames(keep)} in place.`;
  else if (lift.length) cue = `Lift your ${fingerNames(lift)}.`;
  else cue = `Move your ${fingerNames(move)}.`;
  if (!actions.length) return `<p class="hand-cue">${cue}</p>`;
  if (!keep.length && actions.length === 1) return `<p class="hand-cue">${actions[0]}</p>`;
  return `<details class="hand-cue">
    <summary>${cue}</summary>
    <p>From step ${number - 1} to step ${number}</p>
    <ol>${actions.map(action => `<li>${action}</li>`).join('')}</ol>
  </details>`;
}

function guideText(step, event, s, limits, previous, number) {
  const change = fingerChange(previous, step);
  const cue = transition(previous, step, number, s, change);
  if (!event.notes.length) return '<p>Rest. Leave the strings silent for this step.</p>' + cue;
  const open = event.notes.filter(n => n.fret === s.capo).map(n => stringNumber(s, n.stringId));
  const skipped = Array.from({ length: s.stringCount }, (_, i) => i + 1)
    .filter(n => !event.notes.some(note => stringNumber(s, note.stringId) === n));
  const chord = event.notes.length > 1;
  const title = `<h3>${namedNotes(event, s).map(pitchName).join(' · ')}</h3>`;
  if (step.reason) return title + `<p class="hand-warning">${{
    reach: reachWarning(heldSpan(event.notes, s.capo, limits.scale), limits),
    barre: 'This shape needs more than four separate fingers. Allow barres or try a smaller chord.',
    shape: 'No four-finger shape found. Try fewer notes or another position.',
  }[step.reason]}</p>`;
  const instructions = step.fingers.map(({ finger, fret, strings }) => {
    const nums = strings.map(id => stringNumber(s, id));
    const action = nums.length === 1 ? `String ${nums[0]}` : `Barre strings ${nums[0]} to ${nums.at(-1)}`;
    return `<li><strong><span>${finger}</span>${names[finger]}</strong>${action} · fret ${fret}</li>`;
  });
  const barre = step.fingers.some(group => group.strings.length > 1);
  return `${title}${cue}
    ${chord && instructions.length ? diagram(step, event, s, change?.keep || []) : ''}
    ${instructions.length ? `<ul class="hand-list">${instructions.join('')}</ul>` : ''}
    ${open.length ? `<p>Play ${open.length === 1 ? 'string' : 'strings'} ${open.join(', ')} open${s.capo ? ` at capo ${s.capo}` : ''}. No finger needed.</p>` : ''}
    ${chord && skipped.length ? `<p>Skip ${skipped.length === 1 ? 'string' : 'strings'} ${skipped.join(', ')}.</p>` : ''}
    ${barre ? '<p>For a barre, lay one finger across the marked strings.</p>' : ''}
    ${step.shift && previous && !change ? `<p>Move your hand toward ${step.shift > 0 ? 'higher' : 'lower'} frets.</p>` : ''}`;
}

function reachComparison(before, after, settings, limits) {
  const width = event => {
    const span = heldSpan(event.notes, settings.capo, limits.scale);
    return span ? Math.ceil(span.width * 10) / 10 : 0;
  };
  const from = width(before), to = width(after);
  if (!from && !to) return '';
  let text;
  if (!to) {
    const held = after.notes.filter(n => n.fret > settings.capo);
    text = !held.length ? 'Play only open strings.' : held.length === 1 ? 'Only one note to press.' :
      `All pressed notes share fret ${held[0].fret}.`;
  } else if (!from) text = `This adds a fret gap of about ${to} mm.`;
  else text = from === to ? `Same fret spacing, about ${to} mm.` :
    `Fret spacing changes from about ${from} mm to ${to} mm.`;
  return `<p class="hand-comparison">${text}</p>`;
}

function drillWarning(project) {
  return project.practice?.notesPerString || project.practice?.notesPerStringRandom || project.practice?.stringsRandom
    ? '<p>This can change a string-crossing drill. It uses the available strings without enforcing random subsets or notes per string.</p>' : '';
}

function changes(project, result) {
  if (!result.project) return `<p>${esc(result.reason)}</p><button data-action="close-modal">Done</button>`;
  const { settings } = project;
  const position = note => `S${stringNumber(settings, note.stringId)} · ${note.fret === settings.capo ? (settings.capo ? 'capo' : 'open') : 'fret ' + note.fret}`;
  const namesByStep = new Map();
  const rows = result.changes.map(({ step, from, to }) => {
    if (!namesByStep.has(step)) namesByStep.set(step, namedNotes(project.events[step - 1], settings));
    const note = namesByStep.get(step).find(n => n.stringId === from.stringId);
    const pitch = pitchName(note);
    return `<tr><th scope="row">${step} · ${pitch}</th><td>${position(from)}</td><td>${position(to)}</td></tr>`;
  }).join('');
  return `<p class="movement-score"><strong>Movement score ${result.before} → ${result.after}</strong><br>
      Lower means less estimated movement or stretch. Same notes and timing.</p>
    ${drillWarning(project)}
    <div class="position-preview" role="region" tabindex="0" aria-label="Proposed string and fret changes">
      <table><thead><tr><th>Step · pitch</th><th>Current</th><th>Suggested</th></tr></thead><tbody>${rows}</tbody></table>
    </div>
    <p>S means string. ${result.changedNotes} ${result.changedNotes===1?'note changes':'notes change'} in ${result.changedSteps} ${result.changedSteps===1?'step':'steps'}. Undo restores the original.</p>
    <div class="button-row">
      <button id="fingering-apply" class="primary">Apply suggested positions</button>
      <button data-action="close-modal">Keep current</button>
    </div>`;
}

export function previewFingering(project, range, openModal, apply) {
  if (!project.events.length || document.body.classList.contains('recalling-hidden')) return;
  const { min, max } = range;
  const selected = project.events.findIndex(event => event.id === project.selectedId) + 1;
  let step = selected >= min && selected <= max ? selected : min;
  let result, limits, original, proposed, preview = false;
  const scope = passageLabel(range, project.events.length);
  const modal = openModal(`<h2>Finger guide</h2>
    <div id="hand-guide">
      ${min === max ? `<p>Step ${step}</p>` : `<div class="hand-steps">
        <button id="hand-previous" aria-label="Previous step">←</button>
        <select id="hand-step" aria-label="Step in ${scope}">${Array.from({ length: max - min + 1 }, (_, i) =>
          `<option value="${i + min}" ${step === i + min ? 'selected' : ''}>Step ${i + min} of ${project.events.length}</option>`).join('')}</select>
        <button id="hand-next" aria-label="Next step">→</button>
      </div>`}
      <div class="hand-choices" role="group" aria-label="Positions to view">
        <button id="hand-current">Current</button><button id="hand-suggested">Suggested</button>
      </div>
      <button id="hand-alternate" aria-controls="hand-options-nav hand-instructions hand-one"></button>
      <div class="hand-steps" id="hand-options-nav" hidden>
        <button id="hand-option-prev" aria-label="Previous position">←</button>
        <span id="hand-option-count"></span>
        <button id="hand-option-next" aria-label="Next position">→</button>
      </div>
      <label id="hand-sort" hidden><input type="checkbox" id="hand-short-first"> Smallest fret gap first</label>
      <div id="hand-instructions" aria-live="polite" aria-atomic="true"></div>
      <details id="hand-blocked">
        <summary></summary>
        <p></p>
      </details>
      <div id="hand-one" hidden></div>
      ${profileControls(project.settings)}
      <div id="hand-changes"></div>
    </div>`);
  const $ = selector => modal.querySelector(selector);
  const profile = setupProfile($, project.settings, calculate);
  const alternate = $('#hand-alternate'), blocked = $('#hand-blocked');
  const shortFirst = $('#hand-short-first');
  let options, option = -1, preferShort;

  function show() {
    const single = option >= 0 ? options.at(option, shortFirst.checked) : null;
    const p = single ? single.project : preview ? result.project : project;
    // A one-step preview changes no earlier placement. Compare it with
    // the previous grip the player saw in Current, even when looking ahead
    // in the alternative would have suggested different earlier fingers.
    const line = preview ? proposed : original;
    const guide = (single ? handGuide(p, limits) : line)[step - 1];
    const label = single ? `Position ${option + 1} of ${options.count}` : preview ? 'Suggested' : 'Current';
    $('#hand-current').setAttribute('aria-pressed', !preview && !single);
    $('#hand-suggested').setAttribute('aria-pressed', preview);
    alternate.textContent = single ? 'Back to current position' : `Try another position for step ${step}`;
    $('#hand-options-nav').hidden = !single || options.count < 2;
    $('#hand-sort').hidden = !single || !options.differentWidths;
    $('#hand-one').hidden = !single;
    $('#hand-changes').hidden = !!single;
    if (single) {
      $('#hand-option-count').textContent = label;
      $('#hand-option-prev').setAttribute('aria-disabled', option === 0);
      $('#hand-option-next').setAttribute('aria-disabled', option === options.count - 1);
      const change = single.after < single.before ? 'Less' : single.after === single.before ? 'Same' : 'More';
      $('#hand-one').innerHTML = `<p>${change} estimated movement around step ${step} (${single.before} → ${single.after}). Same notes and timing. Undo restores the original.</p>
        ${drillWarning(project)}
        <button class="primary" id="hand-apply-one">Apply only step ${step}</button>`;
      $('#hand-apply-one').onclick = () => apply(single.project, range);
    } else $('#hand-one').replaceChildren();
    const compare = single ? reachComparison(project.events[step - 1], p.events[step - 1], p.settings, limits) : '';
    $('#hand-instructions').innerHTML = `<span class="sr-only">${label}, step ${step}.</span>` + compare +
      guideText(guide, p.events[step - 1], p.settings, limits, step > min ? line[step - 2] : null, step);
    profile.describe(p.events[step - 1].notes, limits, guide.width);
  }

  function goTo(next) {
    step = next;
    option = -1;
    if (min !== max) {
      $('#hand-previous').setAttribute('aria-disabled', step === min);
      $('#hand-next').setAttribute('aria-disabled', step === max);
      $('#hand-step').value = step;
    }
    options = stepOptions(project, step, limits);
    shortFirst.checked = options.differentWidths && (preferShort ?? original[step - 1].reason === 'reach');
    // A single option already offered for this step needs only one button.
    const suggestedAlone = result.changedSteps === 1 && result.changes[0].step === step;
    alternate.hidden = !options.count || (options.count === 1 && suggestedAlone);
    blocked.hidden = !!options.count || !project.events[step - 1].notes.length;
    blocked.open = false;
    blocked.querySelector('summary').textContent = project.events[step - 1].locked
      ? `Step ${step} is locked` : `Why step ${step} stays here`;
    blocked.querySelector('p').textContent = options.reason || '';
    show();
  }

  function calculate() {
    limits = profile.limits();
    result = suggestFingering(project, range, limits);
    original = handGuide(project, limits);
    proposed = result.project && handGuide(result.project, limits);
    if (!proposed) preview = false;
    $('.hand-choices').hidden = !proposed;
    $('#hand-changes').innerHTML = changes(project, result);
    if (result.project) $('#fingering-apply').onclick = () => apply(result.project, range);
    if (min !== max) {
      for (const item of $('#hand-step').options) {
        const hint = original[item.value - 1].reason;
        item.textContent = hint ? `Step ${item.value} · check ${hint}` : `Step ${item.value} of ${project.events.length}`;
      }
    }
    goTo(step);
  }

  if (min !== max) {
    $('#hand-previous').onclick = () => { if (step > min) goTo(step - 1); };
    $('#hand-next').onclick = () => { if (step < max) goTo(step + 1); };
    $('#hand-step').onchange = event => goTo(Number(event.target.value));
  }
  shortFirst.onchange = () => { preferShort = shortFirst.checked; option = 0; show(); };
  $('#hand-current').onclick = () => { preview = false; option = -1; show(); };
  $('#hand-suggested').onclick = () => { preview = true; option = -1; show(); };
  alternate.onclick = () => { preview = false; option = option < 0 ? 0 : -1; show(); };
  $('#hand-option-prev').onclick = () => { if (option > 0) { option--; show(); } };
  $('#hand-option-next').onclick = () => { if (option + 1 < options.count) { option++; show(); } };
  calculate();
}
