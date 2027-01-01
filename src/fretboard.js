import { stringNumber, stringsOf } from './model.js';
import { DEGREES, mod, pretty, spellPitch } from './theory.js';
import { patternPositions, noteState } from './note-state.js';
import { chordSegments, selectedInk } from './layout.js';
import { signed } from './interval-view.js';
import { esc } from './ui.js';

const $ = selector => document.querySelector(selector);
const pos = n => `${n.stringId}:${n.fret}`;

function frame(settings, event, analysis, simple, halfSteps) {
  const { colorReference, tonic, pinnedMidi } = settings;
  const pinned = colorReference === 'pinned';
  const root = pinned ? pinnedMidi : colorReference === 'chord' ? analysis.selected?.root ?? tonic : tonic;
  const names = new Map(analysis.notes.map(n => [n.id, n.name]));
  const notes = new Map(event?.notes.map(note => [pos(note), note]));
  return { settings, event, root, pinned, names, notes, simple, halfSteps, analysis };
}

function stringLabel(string, { settings, event }) {
  const muted = event?.kind === 'chord' && !event.notes.some(n => n.stringId === string.id);
  return `${stringNumber(settings, string.index)}${muted ? ' · ×' : ''}${string.enabled ? '' : ' · off'}`;
}

// Initial HTML and incremental playback share the same spelling, color and
// accessible-name calculation. A position is always a physical string + fret.
function describe(cell, state, colorFor) {
  const { settings: s, simple, halfSteps, root, pinned } = state;
  const { key, midi, pc, inKey, inPattern, string, fret } = cell;
  const note = state.notes.get(key);
  const name = state.names.get(note?.id) ?? spellPitch(midi, s, note?.spelling);
  const pitch = pretty(name), degree = DEGREES[mod(pc - s.tonic)];
  const label = !simple && s.labels === 'degrees' ? degree : pretty(s.showOctaves ? name : name.replace(/-?\d+$/, ''));
  const step = pinned ? midi - root : mod(midi - root);
  const second = simple ? '' : halfSteps ? step : s.labels === 'both' ? degree : '';
  const visible = second !== '' && (!halfSteps || inKey || note)
    ? `${label} ${second}${halfSteps ? ' half steps' : ''}, ${pitch}`
    : label === degree ? `${label}, ${pitch}` : pitch;
  const aria = `${visible}, string ${stringNumber(s, string.index)}, fret ${fret}${string.enabled ? '' : ', excluded from generation'}${note ? ', selected' : ''}${inPattern ? ', in pattern' : ''}${inKey ? ', in key' : ', outside key'}`;
  const color = colorFor(midi, state.analysis);
  const help = simple ? '' : `${pitch} · ${midi} MIDI · ${(440 * 2 ** ((midi - 69) / 12)).toFixed(2)} Hz. ${signed(step)} half steps from the interval reference${pinned ? " (actual register)" : " (mod 12)"}. Tap to hear. Edit toggles notes. Explore only plays. Hold and drag sideways to slide or vertically to bend. Right-click or Shift+F10 edits the key.`;
  return { label, second, aria, color, ink: selectedInk(color), help, selected: !!note };
}

function fretMarkup(cell, state, colorFor, active, playing) {
  const { key, fret, pc, inKey, inPattern } = cell;
  const v = describe(cell, state, colorFor);
  const { kind, classes } = noteState(inKey, inPattern, v.selected);
  return `<button ${playing ? 'disabled' : ''} class="fret ${classes} ${inKey ? 'in-key' : ''} ${v.selected ? 'selected' : ''} ${pc === state.settings.tonic ? 'tonic' : ''} ${fret === state.settings.capo ? 'open-fret' : ''}"
      data-note-state="${kind}" data-pos="${key}" data-pc="${pc}" ${v.help ? `data-help="${esc(v.help)}"` : ''}
      aria-label="${esc(v.aria)}" aria-pressed="${v.selected}" tabindex="${active ? 0 : -1}"
      style="--note-color:${v.color};--note-ink:${v.ink}"><span class="note-disc">${esc(v.label)}${v.second === '' ? '' : ` <small${state.halfSteps ? ' class="half-step-label"' : ''}>${v.second}</small>`}</span></button>`;
}

function patchFret(cell, state, colorFor) {
  const node = cell.node;
  const v = describe(cell, state, colorFor);
  node.classList.toggle('selected', v.selected);
  node.classList.toggle('current-note', v.selected);
  if (node.dataset.recallLabel !== undefined) {
    // Update only the stored name. The challenge owns the masked button.
    node.dataset.recallLabel = v.aria;
  } else {
    node.setAttribute('aria-label', v.aria);
    node.setAttribute('aria-pressed', String(v.selected));
  }
  if (v.help && v.help !== node.dataset.help) {
    node.dataset.help = v.help;
    node.setAttribute('aria-description', v.help);
  }
  const disc = node.firstElementChild, small = disc.querySelector('small');
  const label = v.label + (small ? ' ' : '');
  if (disc.firstChild.nodeValue !== label) disc.firstChild.nodeValue = label;
  if (small && small.textContent !== String(v.second)) small.textContent = v.second;
  if (node.style.getPropertyValue('--note-color') !== v.color) {
    node.style.setProperty('--note-color', v.color);
    node.style.setProperty('--note-ink', v.ink);
  }
}

export function createFretboard({ project, currentEvent, analysis, colorFor, simple, halfSteps, playing }) {
  let previous, activeKey, lastPlaying, observer;
  const cells = new Map();
  let labels = [];
  const read = () => {
    const event = currentEvent();
    return frame(project().settings, event, analysis(event), simple(), halfSteps());
  };
  function view() {
    previous = read();
    lastPlaying = playing();
    const s = previous.settings, positions = patternPositions(project().events);
    const strings = stringsOf(s).reverse();
    const frets = [s.capo];
    for (let f = Math.max(s.fretMin, s.capo + 1); f <= s.fretMax; f++) frets.push(f);
    if (s.leftHanded) frets.reverse();
    cells.clear();
    for (const string of strings) for (const fret of frets) {
      const key = `${string.id}:${fret}`, midi = string.open + fret, pc = mod(midi);
      cells.set(key, { key, string, fret, midi, pc, inKey: !!(s.keyMask & (1 << pc)), inPattern: positions.has(key) });
    }
    if (!cells.has(activeKey)) activeKey = cells.keys().next().value;
    const guide = simple() ? 'Guitar neck. Arrow keys move. Hold Enter or Space to hear a note.'
      : 'Interactive fretboard. Arrow keys move. Enter toggles a note. Shift F10 toggles key membership.';
    const numbers = frets.map(f => `<span class="fret-number">${f === s.capo ? `<b>${s.capo ? 'CAPO ' + f : 'OPEN'}</b>` : f}<i>${[3,5,7,9].includes(f % 12) ? '•' : f % 12 === 0 ? '••' : ''}</i></span>`);
    const rows = strings.map(string => {
      const weight = Math.min(2.8, 0.65 + (s.stringCount - 1 - string.index) * 0.28);
      const buttons = frets.map(f => {
        const cell = cells.get(`${string.id}:${f}`);
        return fretMarkup(cell, previous, colorFor, cell.key === activeKey, lastPlaying);
      });
      return `<div class="string-row" style="--string-weight:${weight}px"><span class="string-label"><strong>${pretty(spellPitch(string.open, s))}</strong><small>${stringLabel(string, previous)}</small></span>${buttons.join('')}</div>`;
    });
    return `<div class="board-scroll" tabindex="-1"><div id="fretboard" class="fretboard" role="group" aria-label="${guide}" style="--columns:${frets.length}"><div class="fret-header"><span>STRING</span>${numbers.join('')}</div>${rows.join('')}</div></div>`;
  }
  function mount() {
    observer?.disconnect();
    const scroll = $('.board-scroll'), neck = $('#fretboard');
    for (const node of neck.querySelectorAll('.fret')) cells.get(node.dataset.pos).node = node;
    const strings = stringsOf(project().settings).reverse();
    labels = [...neck.querySelectorAll('.string-label small')].map((node,i) => ({ node, string: strings[i] }));
    observer = new ResizeObserver(drawChordShape);
    observer.observe(scroll);
    observer.observe(neck);
    scroll.addEventListener('scroll', updateNeckNavigation, { passive: true });
    drawChordShape();
  }
  function refresh() {
    if (!previous) return;
    const state = read(), nextPlaying = playing();
    if (lastPlaying !== nextPlaying) {
      for (const cell of cells.values()) cell.node.disabled = nextPlaying;
      lastPlaying = nextPlaying;
    }
    // A changed chord root redefines every interval. Otherwise visit only
    // positions that were active before or are active now.
    const keys = state.root !== previous.root ? cells.keys() : new Set([...previous.notes.keys(), ...state.notes.keys()]);
    for (const key of keys) {
      const cell = cells.get(key);
      if (cell?.node) patchFret(cell, state, colorFor);
    }
    for (const { node, string } of labels) {
      const text = stringLabel(string, state);
      if (node.textContent !== text) node.textContent = text;
    }
    previous = state;
    drawChordShape();
  }
  function focus(node) {
    if (node.dataset.pos === activeKey) return;
    const old = cells.get(activeKey)?.node;
    if (old) old.tabIndex = -1;
    node.tabIndex = 0;
    activeKey = node.dataset.pos;
  }

  function updateNeckNavigation() {
    const nav = $(".neck-navigation"), scroll = $(".board-scroll");
    if (!nav || !scroll) return;
    const limit = scroll.scrollWidth - scroll.clientWidth;
    nav.hidden = limit <= 2;
    if (nav.hidden) return;
    nav.querySelector('[data-neck-pan="-1"]').setAttribute("aria-disabled", scroll.scrollLeft <= 1);
    nav.querySelector('[data-neck-pan="1"]').setAttribute("aria-disabled", scroll.scrollLeft >= limit - 1);

    // Count a fret when its centre clears the pinned string labels.
    const left = scroll.querySelector(".string-label").getBoundingClientRect().right;
    const right = scroll.getBoundingClientRect().right;
    const visible = [...scroll.querySelectorAll(".fret-number")].filter(cell => {
      const rect = cell.getBoundingClientRect();
      const centre = rect.left + rect.width / 2;
      return centre >= left && centre <= right;
    });
    const frets = visible.filter(cell => !cell.querySelector("b")).map(cell => cell.firstChild.textContent);
    const end = visible.find(cell => cell.querySelector("b"));
    const range = frets.length > 1 ? "Frets " + frets[0] + "–" + frets.at(-1) : frets.length ? "Fret " + frets[0] : "";
    const label = [end?.querySelector("b").textContent, range].filter(Boolean).join(" · ");
    const status = nav.querySelector("span");
    if (status.textContent !== label) status.textContent = label;
  }

  function drawChordShape() {
    const neck = document.getElementById('fretboard');
    if (!neck) return;
    updateNeckNavigation();
    neck.classList.toggle('left-handed', project().settings.leftHanded);
    neck.querySelector('.chord-shape')?.remove();
    const segments = chordSegments(currentEvent(), stringsOf(project().settings).reverse());
    if (!segments.length) return;
    const box = neck.getBoundingClientRect(), ns = 'http://www.w3.org/2000/svg';
    if (!box.width || !box.height) return;
    const svg = document.createElementNS(ns, 'svg');
    svg.classList.add('chord-shape'); svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    for (const segment of segments) {
      const endpoints = [segment.from, segment.to].map(n => neck.querySelector(`[data-pos="${n.stringId}:${n.fret}"] .note-disc`));
      if (endpoints.some(n => !n)) continue;
      const points = endpoints.map(n => { const r = n.getBoundingClientRect(); return [r.x-box.x+r.width/2, r.y-box.y+r.height/2]; });
      for (const underlay of [true, false]) {
        const line = document.createElementNS(ns, 'line');
        line.setAttribute('x1', points[0][0]); line.setAttribute('y1', points[0][1]);
        line.setAttribute('x2', points[1][0]); line.setAttribute('y2', points[1][1]);
        line.setAttribute('class', `${underlay ? 'shape-outline' : 'shape-line'}${segment.skipped ? ' muted-span' : ''}`);
        svg.append(line);
      }
    }
    neck.append(svg);
  }
  return { view, mount, refresh, focus };
}
