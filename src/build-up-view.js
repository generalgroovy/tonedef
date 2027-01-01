import { buildUpPlan, levelNumber } from './build-up.js';
import { LEVELS } from './combinations.js';
import { pretty, spellPitch } from './theory.js';
import { esc } from './ui.js';

const option = (value,label,selected) =>
  `<option value="${value}" ${selected?'selected':''}>${esc(label)}</option>`;
const numberOptions = current => Array.from({length:9},(_,i)=>
  option(i+2,String(i+2),i+2===current)).join('');
const format = n => n.toLocaleString('en-US');

export function buildUpControls(project, {field,keyFields,strings,ranges,transport,rhythmDetail,busy,errorText}) {
  const rule=project.practice.ladder, level=levelNumber(rule);
  const {notes,pitches,total,current,problem,at}=buildUpPlan(project);
  const name = midi => pretty(spellPitch(midi, project.settings));
  const values = notes.map(n=>name(n.midi));
  const disabled = busy || !total ? 'disabled' : '';
  const next = current ? current===total ? 'Start over' : 'Next pattern' : 'Make pattern';
  const position = current ? `Pattern ${format(current)} of ${format(total)}` :
    `${format(total)} possible ${total===1?'pattern':'patterns'}`;
  const line = total ? at(current || 1).map(i=>values[i]).join(' → ') : '';
  const showError = problem || errorText;
  return `<section class="build-up" aria-label="Build up">
    <label for="ladder-level">Level<select id="ladder-level" data-ladder="level">
      ${!level?'<option disabled selected>Custom</option>':''}
      ${LEVELS.map((l,i)=>option(i+1,`${i+1} · ${l.pool} notes · ${l.size} steps`,level===i+1)).join('')}
    </select></label>
    ${total?`<div class="build-preview" role="status" aria-atomic="true">
      <strong>${position}</strong>
      <span>${current?'Now':'First'} · ${esc(line)}</span>
      ${current?`<progress value="${current}" max="${total}" aria-label="Pattern number in this level"></progress>`:''}
    </div>`:''}
    <div class="practice-actions">
      ${current>1?`<button id="ladder-back" aria-label="Previous pattern" data-ladder-action="back" ${disabled}>←</button>`:''}
      <button id="practice-new" class="primary practice-new" data-action="practice" ${disabled}>${next}</button>
      ${current && level && level<LEVELS.length?`<button id="ladder-harder" data-ladder-action="harder" ${disabled}>Level ${level+1} →</button>`:''}
    </div>
    ${busy?'<button data-action="cancel-generation">Cancel</button>':''}
    ${showError?`<p id="practice-error" role="alert" class="practice-error">${esc(showError)}</p>`:''}
    <details id="ladder-options"><summary>Change the challenge</summary>
      <p>Choose how many notes to draw from and how many to play. Each level adds a note. Some add a step too.</p>
      <div class="practice-row">
        <label>Notes to use<select id="ladder-pool" data-ladder="pool">${numberOptions(rule.pool)}</select></label>
        <label>Steps to play<select id="ladder-size" data-ladder="size">${numberOptions(rule.size)}</select></label>
      </div>
      <label>Note order<select id="ladder-kind" data-ladder="kind">
        ${option('rise','Low to high',rule.kind==='rise')}
        ${option('order','Any order · use each at most once',rule.kind==='order')}
        ${option('return','Allow returns · no immediate repeats',rule.kind==='return')}
      </select></label>
      ${keyFields}
      <label>Lowest note<select id="ladder-start" data-ladder="start">
        ${option('','Auto · near home',rule.start===null)}
        ${rule.start!==null&&!pitches.includes(rule.start)?option(rule.start,name(rule.start)+' · unavailable',true):''}
        ${pitches.map(m=>option(m,name(m),m===rule.start)).join('')}
      </select></label>
      ${values.length?`<p>Notes · ${esc(values.join(' · '))}</p>`:''}
      ${total>1?`<div class="ladder-jump"><label>Pattern number<input type="number" id="ladder-rank" min="1" max="${total}" step="1" required value="${current||1}"></label>
        <button id="ladder-go" data-ladder-action="jump" ${disabled}>Go</button></div>`:''}
      <p>Low to high counts each group once. Any order also counts rearrangements. A return lets you play a note again after a different one. Two strings playing the same pitch count once.</p>
      <p>Only orders that fit your jumps and kept steps count. Regular pattern rules and random choices wait until you leave Build up.</p>
    </details>
  </section>
  ${transport}
  <details id="practice-shape"><summary>Strings, rhythm &amp; reach</summary>
    ${strings}
    ${field('maxLeap','Largest jump · half steps')}
    ${ranges}
    <details id="practice-more"><summary>Rhythm &amp; picking</summary>
      ${field('rhythmPattern','Rhythm')}${rhythmDetail}${field('picking','Picking for new notes')}
      ${project.settings.picking==='fingers'?field('fingerPattern','Finger order'):''}${field('metronome')}
    </details>
    <details id="practice-reach"><summary>Pitch limits</summary>${['allowOpen','inKey','lowPitch','highPitch'].map(k=>field(k)).join('')}</details>
  </details>
  <button id="leave-build-up" data-ladder-action="off">Back to regular patterns</button>`;
}
