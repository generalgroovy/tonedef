import { pulseGuide, scorePlan, stepWords } from './score.js';
import { printSystems } from './staff.js';
import { esc } from './ui.js';

// Real text is selectable and can reflow on the page. A row is one
// attack or rest, even when the staff needed several tied symbols.
function printWords(project, plan, range) {
  const steps = plan.events.filter(e => !range || e.index + 1 >= range.min && e.index + 1 <= range.max);
  if (!steps.length) return '';
  const { meter, tempo, capo } = project.settings;
  const scope = steps.length === 1 ? 'Step ' + (steps[0].index + 1)
    : `Steps ${steps[0].index + 1}–${steps.at(-1).index + 1}`;
  const rows = steps.map(e => {
    const { when, action, positions, timing } = stepWords(e, plan);
    return `<tr data-word-step="${e.index + 1}">
      <th scope="row">Step ${e.index + 1}<br><span>${when}</span></th>
      <td><strong>${action}</strong>${positions.map(s => '<br>' + esc(s)).join('')}</td>
      <td>${timing}</td>
    </tr>`;
  });
  return `<table class="print-words" aria-label="Steps in words">
    <colgroup><col><col style="width: 44%"><col></colgroup>
    <thead>
      <tr><th colspan="3" scope="colgroup"><strong>${esc(project.title) || 'ToneDef'} · ${scope}</strong>
        <p>${meter} · ${tempo} quarter notes/min · ${capo ? 'Capo at fret ' + capo : 'No capo'}. The numbers match the fretboard. String 1 is at the top.</p>
        <p>${pulseGuide(plan)} Bar and pulse numbers follow the full pattern.</p>
      </th></tr>
      <tr><th scope="col">Start</th><th scope="col">What to play</th><th scope="col">How long</th></tr>
    </thead>
    <tbody>${rows.join('')}</tbody>
  </table>`;
}

// Put a short header on every system. The browser chooses page breaks for
// the actual paper and margins, so every page starts with its own context.
export function scorePrintMarkup(project, { range, tab = true, words = false } = {}) {
  const plan = scorePlan(project);
  if (words) return printWords(project, plan, range);
  const systems = printSystems(plan, { range, tab });
  const { meter, tempo, capo } = project.settings;
  return systems.map(({ first, last, svg, custom }, index) => {
    const steps = first.index === last.index ? 'Step ' + (first.index + 1)
      : `Steps ${first.index + 1}–${last.index + 1}`;
    const beat = 1 + Math.floor(first.start % plan.barTicks / plan.beatTicks);
    const extra = first.start % plan.beatTicks;
    const start = `Bar ${first.bar} · pulse ${beat}${extra ? ' + ' + extra + ' ticks' : ''}`;
    const exact = custom.map(p => `Step ${p.index + 1} · ${p.pitches.map(n => esc(n.name)).join(' ') || 'Rest'} · ${p.ticks} ticks`);
    const carry = first.start > plan.events[first.index].start
      ? `${first.tieIn ? 'Keep holding' : 'Continue the rest on'} step ${first.index + 1}. ` : '';
    const following = systems[index + 1]?.first.index === last.index
      ? `<p>Step ${last.index + 1} continues on line ${index + 2}. ${last.tieOut ? 'Keep holding.' : 'Stay silent.'}</p>` : '';
    const description = plan.events.slice(first.index, last.index + 1).map(e => {
      const { action, positions, timing } = stepWords(e, plan);
      const notes = tab ? positions.join('. ') : e.pitches.map(n => n.name).join(', ');
      const continuation = e.index === first.index && first.start > e.start ? ' continued' : '';
      return `Step ${e.index + 1}${continuation}. ${continuation ? '' : action + '. '}${notes}. ${timing} in total.`;
    }).join(' ');
    return `<section class="print-system">
      <header><strong>${esc(project.title) || 'ToneDef'}</strong>
        <span>${steps} · Line ${index + 1} of ${systems.length}</span></header>
      <p>${carry}${start} · ${meter} · ${tempo} quarter notes/min · ${capo ? 'Capo ' + capo : 'No capo'}${tab ? ' · Physical frets · ( ) hold' : ''}</p>
      <div role="img" aria-label="${esc(description)}">${svg}</div>
      ${exact.length ? `<p>${exact.join(' / ')} · 96 ticks per quarter note</p>` : ''}
      ${following}
    </section>`;
  }).join('');
}

// Keep print content out of the editor and storage. Native Print and the
// score button both use the visible panel and its latest selection.
const sources = new WeakMap();
export function registerScorePrinter(panel, project, range) {
  sources.set(panel, { project, range });
}

function clearPrint() {
  document.getElementById('score-printout')?.remove();
}

function preparePrint() {
  clearPrint();
  const panel = document.getElementById('pattern-notation');
  if (!panel?.open || document.body.classList.contains('recalling-hidden') || !panel.getClientRects().length) return;
  const source = sources.get(panel);
  if (!source || !panel.querySelector('#score-print-range')) return;
  const project = source.project();
  const choice = panel.querySelector('#score-print-range').value;
  const step = project.events.findIndex(e => e.id === project.selectedId) + 1;
  const range = choice === 'passage' ? source.range : choice === 'step' && step ? { min: step, max: step } : null;
  const tab = panel.querySelector('#score-print-tab').checked;
  const words = panel.querySelector('#score-print-layout').value === 'words';
  const sheet = document.createElement('article');
  sheet.id = 'score-printout';
  sheet.innerHTML = scorePrintMarkup(project, { range, tab, words });
  if (sheet.children.length) document.body.append(sheet);
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeprint', preparePrint);
  window.addEventListener('afterprint', clearPrint);
}
