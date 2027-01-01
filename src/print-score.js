import { scorePlan } from './score.js';
import { printSystems } from './staff.js';
import { esc } from './ui.js';

// Put a short header on every system. The browser chooses page breaks for
// the actual paper and margins, so every page starts with its own context.
export function scorePrintMarkup(project, { range, tab = true } = {}) {
  const plan = scorePlan(project);
  const systems = printSystems(plan, { range, tab });
  const { meter, tempo, capo } = project.settings;
  return systems.map(({ first, last, svg, custom }, index) => {
    const steps = first.index === last.index ? 'Step ' + (first.index + 1)
      : `Steps ${first.index + 1}–${last.index + 1}`;
    const beat = 1 + Math.floor(first.start % plan.barTicks / plan.beatTicks);
    const extra = first.start % plan.beatTicks;
    const start = `Bar ${first.bar} · pulse ${beat}${extra ? ' + ' + extra + ' ticks' : ''}`;
    const exact = custom.map(p => `Step ${p.index + 1} · ${p.pitches.map(n => esc(n.name)).join(' ') || 'Rest'} · ${p.ticks} ticks`);
    const description = plan.events.slice(first.index, last.index + 1).map(e => {
      const pitch = e.pitches.map(n => n.name).join(', ') || 'Rest';
      const positions = tab ? e.tab.map(n => `String ${n.string}, fret ${n.fret}`).join('. ') : '';
      const continuation = e.index === first.index && first.start > e.start ? ' continued' : '';
      return `Step ${e.index + 1}${continuation}. ${pitch}. ${e.duration} ticks in total. ${positions}`;
    }).join(' ');
    return `<section class="print-system">
      <header><strong>${esc(project.title) || 'ToneDef'}</strong>
        <span>${steps} · Line ${index + 1} of ${systems.length}</span></header>
      <p>${start} · ${meter} · ${tempo} quarter notes/min · ${capo ? 'Capo ' + capo : 'No capo'}${tab ? ' · Physical frets · ( ) hold' : ''}</p>
      <div role="img" aria-label="${esc(description)}">${svg}</div>
      ${exact.length ? `<p>${exact.join(' / ')} · 96 ticks per quarter note</p>` : ''}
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
  const sheet = document.createElement('article');
  sheet.id = 'score-printout';
  sheet.innerHTML = scorePrintMarkup(project, { range, tab });
  if (sheet.children.length) document.body.append(sheet);
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeprint', preparePrint);
  window.addEventListener('afterprint', clearPrint);
}
