import { suggestFingering } from './fingering.js';
import { passageLabel } from './focused-practice.js';
import { stringNumber, midiOf } from './model.js';
import { pretty, spellPitch } from './theory.js';
import { esc } from './ui.js';

export function previewFingering(project, range, openModal, apply) {
  const result = suggestFingering(project, range);
  const scope = passageLabel(range, project.events.length);
  const intro = `<h2>Fingering suggestion</h2><p>${scope} · Same pitches and timing. Kept steps stay in place.</p>`;
  if (!result.project) {
    openModal(`${intro}<p>${esc(result.reason)}</p>
      <p>To explore other positions, check the strings and fret ranges under Shape next pattern or choose a longer passage.</p>
      <button data-action="close-modal">Keep current positions</button>`);
    return;
  }
  const { settings } = project;
  const position = note => `S${stringNumber(settings, note.stringId)} · ${note.fret === settings.capo ? (settings.capo ? 'capo' : 'open') : 'fret ' + note.fret}`;
  const rows = result.changes.map(({ step, from, to }) => {
    const note = project.events[step - 1].notes.find(n => n.stringId === from.stringId);
    const pitch = pretty(spellPitch(midiOf(note, settings), settings, note.spelling));
    return `<tr><th scope="row">${step} · ${esc(pitch)}</th><td>${position(from)}</td><td>${position(to)}</td></tr>`;
  }).join('');
  const modal = openModal(`${intro}
    <p class="movement-score"><strong>Movement score ${result.before} → ${result.after}</strong><br>
      Lower means less estimated travel, stretch or skipped strings. Try it on your instrument to judge comfort.</p>
    ${project.practice?.notesPerString || project.practice?.notesPerStringRandom || project.practice?.stringsRandom
      ? '<p>This can change a string-crossing drill. It uses the available strings without enforcing random subsets or notes per string.</p>' : ''}
    <div class="position-preview" role="region" tabindex="0" aria-label="Proposed string and fret changes">
      <table><thead><tr><th>Step · pitch</th><th>Current</th><th>Suggested</th></tr></thead><tbody>${rows}</tbody></table>
    </div>
    <p>S means string. ${result.changedNotes} ${result.changedNotes===1?'note changes':'notes change'} in ${result.changedSteps} ${result.changedSteps===1?'step':'steps'}. Undo restores the original.</p>
    <div class="button-row">
      <button id="fingering-apply" class="primary">Apply positions</button>
      <button data-action="close-modal">Keep current</button>
    </div>`);
  modal.querySelector('#fingering-apply').onclick = () => apply(result.project, range);
}
