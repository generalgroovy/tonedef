import { suggestFingering } from './fingering.js';
import { handGuide, handLimits } from './hand.js';
import { passageLabel } from './focused-practice.js';
import { stringNumber, namedNotes } from './model.js';
import { pretty } from './theory.js';
import { esc } from './ui.js';

const names = ['', 'Index', 'Middle', 'Ring', 'Little'];
const pitchName = note => esc(pretty(note.name));

// Text instructions contain the same information as the diagram. Follow
// the main neck's string numbering and mirror only the fret axis.
function diagram(step, event, s) {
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
    for (const id of strings) pieces.push(cell(frets.indexOf(fret) + 2, stringNumber(s, id) + 1, 'hand-dot', finger));
  return `<div class="hand-board" style="--columns:${frets.length}" aria-hidden="true">${pieces.join('')}</div>`;
}

function guideText(step, event, s) {
  if (!event.notes.length) return '<p>Rest. Leave the strings silent for this step.</p>';
  const open = event.notes.filter(n => n.fret === s.capo).map(n => stringNumber(s, n.stringId));
  const skipped = Array.from({ length: s.stringCount }, (_, i) => i + 1)
    .filter(n => !event.notes.some(note => stringNumber(s, note.stringId) === n));
  const chord = event.notes.length > 1;
  const title = `<h3>${namedNotes(event, s).map(pitchName).join(' · ')}</h3>`;
  if (step.reason) return title + `<p class="hand-warning">${{
    reach: 'These frets are too far apart for this reach. Try another position or a smaller chord.',
    barre: 'This shape needs more than four separate fingers. Allow barres or try a smaller chord.',
    shape: 'No four-finger shape found. Try fewer notes or another position.',
  }[step.reason]}</p>`;
  const instructions = step.fingers.map(({ finger, fret, strings }) => {
    const nums = strings.map(id => stringNumber(s, id));
    const action = nums.length === 1 ? `String ${nums[0]}` : `Barre strings ${nums[0]} to ${nums.at(-1)}`;
    return `<li><strong><span>${finger}</span>${names[finger]}</strong>${action} · fret ${fret}</li>`;
  });
  const barre = step.fingers.some(group => group.strings.length > 1);
  return `${title}
    ${chord && instructions.length ? diagram(step, event, s) : ''}
    ${instructions.length ? `<ul class="hand-list">${instructions.join('')}</ul>` : ''}
    ${open.length ? `<p>Play ${open.length === 1 ? 'string' : 'strings'} ${open.join(', ')} open${s.capo ? ` at capo ${s.capo}` : ''}. No finger needed.</p>` : ''}
    ${chord && skipped.length ? `<p>Skip ${skipped.length === 1 ? 'string' : 'strings'} ${skipped.join(', ')}.</p>` : ''}
    ${barre ? '<p>For a barre, lay one finger across the marked strings.</p>' : ''}
    ${step.shift ? `<p>Move your hand toward ${step.shift > 0 ? 'higher' : 'lower'} frets.</p>` : ''}`;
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
    ${project.practice?.notesPerString || project.practice?.notesPerStringRandom || project.practice?.stringsRandom
      ? '<p>This can change a string-crossing drill. It uses the available strings without enforcing random subsets or notes per string.</p>' : ''}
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
      <div id="hand-instructions" aria-live="polite" aria-atomic="true"></div>
      <details id="hand-options">
        <summary>Reach & barres</summary>
        <label><input id="hand-compact" type="checkbox"> Shorter reach</label>
        <label><input id="hand-separate" type="checkbox"> No barres</label>
        <p id="hand-estimate"></p>
        <p>These choices only change this preview. A hand shape is a starting point. Choose what feels comfortable.</p>
      </details>
      <div id="hand-changes"></div>
    </div>`);
  const $ = selector => modal.querySelector(selector);
  function show() {
    const p = preview ? result.project : project;
    const guide = (preview ? proposed : original)[step - 1];
    if (min !== max) {
      $('#hand-previous').setAttribute('aria-disabled', step === min);
      $('#hand-next').setAttribute('aria-disabled', step === max);
      $('#hand-step').value = step;
    }
    $('#hand-current').setAttribute('aria-pressed', !preview);
    $('#hand-suggested').setAttribute('aria-pressed', preview);
    $('#hand-instructions').innerHTML = `<span class="sr-only">${preview ? 'Suggested' : 'Current'} step ${step}.</span>` +
      guideText(guide, p.events[step - 1], p.settings);
    const spacing = guide.width ? `These frets are about ${guide.width} mm apart. ` : '';
    $('#hand-estimate').textContent = spacing + `The guide uses a ${limits.scale} mm scale length and limits reach to ${limits.maxWidth} mm across at most ${limits.maxGaps} fret gaps.`;
  }
  function calculate() {
    limits = handLimits(project.settings, { compact: $('#hand-compact').checked, noBarres: $('#hand-separate').checked });
    result = suggestFingering(project, range, limits);
    original = handGuide(project, limits);
    proposed = result.project && handGuide(result.project, limits);
    if (!proposed) preview = false;
    $('.hand-choices').hidden = !proposed;
    $('#hand-changes').innerHTML = changes(project, result);
    if (result.project) $('#fingering-apply').onclick = () => apply(result.project, range);
    show();
  }
  if (min !== max) {
    $('#hand-previous').onclick = () => { if (step > min) { step--; show(); } };
    $('#hand-next').onclick = () => { if (step < max) { step++; show(); } };
    $('#hand-step').onchange = event => { step = Number(event.target.value); show(); };
  }
  $('#hand-current').onclick = () => { preview = false; show(); };
  $('#hand-suggested').onclick = () => { preview = true; show(); };
  $('#hand-compact').onchange = $('#hand-separate').onchange = calculate;
  calculate();
}
