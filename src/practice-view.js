import { buildUpControls } from './build-up-view.js';
import { windowTrack, valueSlider } from './range-controls.js';
import { defaultPracticeOptions } from './practice-options.js';
import { stringNumber, stringsOf } from './model.js';
import { RHYTHM_PATTERNS } from './exercises.js';
import { spellPitch, pretty } from './theory.js';
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const disabledControl = (html, id, disabled) => disabled
  ? html.replace(new RegExp(`(<(?:input|select)\\b[^>]*\\bid="${id}"[^>]*)(>)`), '$1 disabled$2')
  : html;

export function practiceControls(project, {field, keyFields, recipes, ranges, coach = '', playback = '', busy, resultText = '', errorText = ''}) {
  const p = project.practice ?? defaultPracticeOptions(), s = project.settings;
  const singleNotes = ['melody', 'arpeggio'].includes(s.generationType);
  const unit = singleNotes ? 'notes' : 'chords';
  const random = (id,label) => `<label class="practice-random"><input id="practice-${id}" type="checkbox" data-practice="${id}" ${p[id] ? 'checked' : ''}>Random ${label}</label>`;
  const number = (id,label,min,max) => `<label for="practice-${id}">${label}<input id="practice-${id}" type="number" data-practice="${id}" data-window-number="${id.replace(/(Min|Max)$/,'')}:${id.endsWith('Min')?'min':'max'}" min="${min}" max="${max}" value="${p[id]}"></label>`;
  const bounds = (kind, minLabel, maxLabel, max) => `<div id="practice-${kind}-bounds" class="practice-bounds">${number(kind+'Min',minLabel,1,max)}${number(kind+'Max',maxLabel,1,max)}${windowTrack({key:kind,id:'bounds-'+kind,range:{min:p[kind+'Min'],max:p[kind+'Max']},min:1,max,label:kind==='count'?'Pattern length':kind==='strings'?'String count':'Group size'})}</div>`;
  const count = disabledControl(field('eventCount',singleNotes?'Notes':'Chords'),'setting-eventCount',p.countRandom);
  const keys = disabledControl(disabledControl(keyFields, 'setting-tonic', p.keyRandom), 'collection', p.modeRandom);
  const groupingConflict = !singleNotes && (p.notesPerString !== 0 || p.notesPerStringRandom);
  const rules = [];
  if (s.generationType === 'melody') {
    if (s.sequencePattern !== 'free') rules.push({ steps:'Scale steps', thirds:'Thirds', groups3:'Groups of 3', groups4:'Groups of 4' }[s.sequencePattern]);
    if (s.melodicContour !== 'random') rules.push({ ascending:'Ascending', descending:'Descending', arch:'Up & down' }[s.melodicContour]);
  }
  const rhythm = RHYTHM_PATTERNS.find(pattern => pattern.id === s.rhythmPattern);
  if (rhythm?.durations) rules.push(rhythm.label);
  const rhythmDetail = rhythm?.durations
    ? `<p class="practice-rule-summary">${escape(rhythm.description)}</p>`
    : field('duration','Note length');
  if (s.practiceRanges.some(range => range.min !== 0 || range.max !== 36)) rules.push('Custom frets');
  if (!s.inKey) rules.push('Outside scale allowed');
  if (s.restRate) rules.push('Rests');
  const activeRules = rules.filter(Boolean);
  const summary = activeRules.length ? ` · ${activeRules.slice(0,2).join(' · ')}${activeRules.length > 2 ? ` · +${activeRules.length-2}` : ''}` : '';
  const reach = ['allowOpen', ...(singleNotes ? ['maxLeap','repeatNotes'] : ['maxSpan']), 'restRate','inKey','lowPitch','highPitch', ...(!singleNotes || s.generationType === 'arpeggio' ? ['chordVocabulary'] : [])];
  const strings = `<fieldset class="practice-strings"><legend>${!p.ladder && p.stringsRandom ? 'Choose from these strings' : 'Strings'} <small>low → high</small></legend><div class="string-choices">${stringsOf(s).map(string => `<button id="practice-string-${string.id}" data-practice-string="${string.id}" aria-pressed="${p.stringIds.includes(string.id)}" ${string.enabled ? '' : 'disabled'} aria-label="Use string ${stringNumber(s,string.id)}, ${escape(pretty(spellPitch(string.open,s)))}"><strong>${escape(pretty(spellPitch(string.open,s)).replace(/-?\d+$/,''))}</strong><small>${stringNumber(s,string.id)}</small></button>`).join('')}</div>${p.ladder?'':random('stringsRandom','strings')}${!p.ladder && p.stringsRandom ? bounds('strings','Fewest strings','Most strings',12) : ''}</fieldset>`;
  const transport = `<div class="practice-row"><div class="practice-value">${field('tempo','Speed · bpm')}${valueSlider('setting-tempo','speed',s.tempo,30,240)}</div>${field('loop','Repeat')}</div>${playback}${coach}`;
  if (p.ladder) return recipes + buildUpControls(project, {
    field, keyFields, ranges, strings, transport, rhythmDetail, busy, errorText,
  });
  return `${recipes}<div class="practice-key">${keys}${random('keyRandom','key')}${random('modeRandom','scale')}</div>
    <div class="practice-actions"><button id="practice-new" class="primary practice-new" data-action="practice" ${busy?'disabled':''}>New pattern</button><button id="build-up" data-ladder-action="on" ${busy?'disabled':''}>Build up</button></div>${busy?'<button data-action="cancel-generation">Cancel</button>':''}${errorText?`<p id="practice-error" class="practice-error" role="alert">${escape(errorText)}</p>`:''}${resultText?`<p class="practice-result" role="status">${escape(resultText)}</p>`:''}
    ${transport}
    <details id="practice-shape"><summary>Shape next pattern <span>${p.countRandom?'Random length':s.eventCount+' '+unit}</span></summary>${field('generationType','Pattern type')}
    <div class="practice-row"><div class="practice-value">${count}${valueSlider('setting-eventCount','pattern length',s.eventCount,1,64,1,p.countRandom)}</div>${random('countRandom','count')}</div>
    ${p.countRandom ? bounds('count',`Fewest ${unit}`,`Most ${unit}`,64) : ''}
    ${strings}
    ${singleNotes ? `<div class="practice-row"><label for="practice-notesPerString">Notes per string<select id="practice-notesPerString" data-practice="notesPerString" ${p.notesPerStringRandom?'disabled':''}>${Array.from({length:17},(_,n) => `<option value="${n}" ${p.notesPerString===n?'selected':''}>${n || 'Any'}</option>`).join('')}</select></label>${random('notesPerStringRandom','group size')}</div>${p.notesPerStringRandom ? bounds('notesPerString','Fewest per string','Most per string',16) : ''}` : ''}
    ${groupingConflict ? '<div id="practice-grouping-conflict" class="practice-conflict"><p>Chords play strings together. Notes per string needs a single-note pattern.</p><button id="practice-free-strings" data-action="practice-free-strings">Use free string choice</button></div>' : ''}
    ${activeRules.length?`<p class="practice-rule-summary">Active rules${escape(summary)}</p>`:''}
    <details id="practice-more"><summary>Order, rhythm & picking</summary>${s.generationType==='melody'?`${field('sequencePattern','Note order')}${field('melodicContour','Direction')}`:''}${field('rhythmPattern','Rhythm')}${rhythmDetail}${field('picking','Picking for new notes')}${s.picking==='fingers'?field('fingerPattern','Finger order'):''}${field('metronome')}</details>
      ${ranges}<details id="practice-reach"><summary>Pitch, reach & rests</summary>${reach.map(id=>field(id)).join('')}</details>
    </details>
    <details id="practice-info"><summary>Info</summary><p>Drag a slider for a value. Drag either numbered end of a range, or its middle grip to move both ends. Type an exact number at any time. Arrows adjust by one; Shift + arrows on a range adjusts by five. Escape cancels a drag; Undo reverses a finished change.</p><p>Random changes only the checked choices. Selected strings are the available pool; disabled strings can be enabled in Instrument → Each string & octave. Notes or chords sets the number of pattern steps; a rest replaces one step.</p><p>Notes per string plays that many notes on each chosen string, from low to high, then starts again. The last group may be shorter. Rests do not count toward a string group. Choose Any for free string changes. This applies to single-note patterns.</p><p>Keep a pattern card to preserve it. If your choices cannot fit a kept card, adjust the choices or release it. Undo brings back your previous pattern.</p><p>The fretboard plays when you tap it. Instrument beside the neck opens tuning, sound and display. Use Studio to edit notes or explore the full theory tools.</p></details>`;
}
