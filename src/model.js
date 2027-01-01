import { ladderProblem } from './combinations.js';
import {
  COLORS,
  maskFor,
  SCALE_DEFS,
  spellPitch,
  spellChordPitch,
  recognize,
  parseNote,
  mod,
} from "./theory.js";
export const PPQ = 96,
  MAX_EVENTS = 128,
  GENERATOR_VERSION = 1;
const number = (label, group, value, min, max, step = 1) => ({
  label,
  group,
  value,
  type: "number",
  min,
  max,
  step,
});
const choice = (label, group, value, options) => ({
  label,
  group,
  value,
  type: "select",
  options,
});
const bool = (label, group, value) => ({
  label,
  group,
  value,
  type: "checkbox",
});
export const SCHEMA = {
  tonicSpelling: choice("Tonic spelling", "Display", "auto", [
    "auto",
    "C",
    "C#",
    "Db",
    "D",
    "D#",
    "Eb",
    "E",
    "Fb",
    "E#",
    "F",
    "F#",
    "Gb",
    "G",
    "G#",
    "Ab",
    "A",
    "A#",
    "Bb",
    "B",
    "Cb",
    "B#",
  ]),
  tonic: choice(
    "Tonic",
    "Key",
    0,
    Array.from({ length: 12 }, (_, i) => i),
  ),
  keyMask: number(
    "Key collection",
    "Key",
    maskFor(0, SCALE_DEFS[0].intervals),
    0,
    4095,
  ),
  accidentals: choice("Spelling preference", "Display", "auto", [
    "auto",
    "sharps",
    "flats",
  ]),
  stringCount: number("Number of strings", "Instrument", 6, 1, 12),
  fretCount: number("Last physical fret", "Instrument", 24, 1, 36),
  capo: number("Capo fret", "Instrument", 0, 0, 36),
  leftHanded: bool("Left-handed neck", "Display", false),
  fretMin: number("First visible fret", "Instrument", 0, 0, 36),
  fretMax: number("Last visible fret", "Instrument", 12, 1, 36),
  allowOpen: bool("Use effective open strings", "Generation", true),
  editorMode: choice("Editor mode", "Editor", "chord", ["chord", "melody"]),
  append: bool("Append / record notes", "Editor", false),
  generationType: choice("Pattern type", "Generation", "progression", [
    "melody",
    "arpeggio",
    "chord",
    "progression",
  ]),
  eventCount: number("Pattern events", "Generation", 4, 1, 64),
  inKey: bool("Generate only key tones", "Generation", true),
  maxSpan: number("Maximum fretted span", "Generation", 4, 0, 12),
  maxLeap: number("Maximum melodic leap", "Generation", 7, 0, 36),
  repeatNotes: bool("Allow consecutive repeated pitches", "Generation", true),
  melodicContour: choice("Melody contour", "Generation", "random", [
    "random", "ascending", "descending", "arch",
  ]),
  sequencePattern: choice("Melodic sequence", "Generation", "free", [
    "free", "steps", "thirds", "groups3", "groups4",
  ]),
  lowPitch: number("Lowest MIDI pitch", "Generation", 24, 0, 127),
  highPitch: number("Highest MIDI pitch", "Generation", 88, 0, 127),
  chordVocabulary: choice("Chord vocabulary", "Generation", "triads", [
    "triads",
    "sevenths",
    "sus",
    "power",
  ]),
  restRate: number("Rest probability (%)", "Generation", 0, 0, 75, 5),
  seed: number("Seed", "Generation", 1731, 1, 2147483646),
  tempo: number("Tempo · quarter notes / min", "Rhythm", 92, 30, 240),
  meter: choice("Meter", "Rhythm", "4/4", [
    "2/4",
    "3/4",
    "4/4",
    "5/4",
    "6/8",
    "7/8",
    "9/8",
    "12/8",
  ]),
  duration: choice(
    "New event duration (ticks)",
    "Rhythm",
    384,
    [24, 32, 48, 64, 96, 144, 192, 288, 384],
  ),
  rhythmPattern: choice("Generated rhythm", "Rhythm", "steady", [
    "steady", "eighth-quarter", "triplets", "syncopated",
    "swing", "gallop", "reverse-gallop", "tresillo",
  ]),
  picking: choice("Picking", "Technique", "free", [
    "free",
    "up",
    "down",
    "fingers",
    "alternate",
  ]),
  fingerPattern: choice("Finger sequence", "Technique", "p i m a", [
    "p i m a",
    "i m",
    "p i m",
    "i m a",
  ]),
  volume: number("Volume (%)", "Playback", 25, 0, 60, 5),
  waveform: choice("Sound", "Playback", "guitar", ["guitar", "sine", "triangle"]),
  loop: bool("Loop pattern", "Playback", false),
  metronome: bool("Metronome", "Playback", false),
  audition: bool("Hear notes on click", "Playback", true),
  labels: choice("Fretboard labels", "Display", "notes", [
    "notes",
    "degrees",
    "both",
  ]),
  showOctaves: bool("Show octaves", "Display", false),
  colorReference: choice("Interval color reference", "Display", "tonic", [
    "tonic",
    "chord",
    "pinned",
  ]),
  pinnedMidi: number("Pinned reference MIDI pitch", "Display", 60, 0, 127),
};
const standard = [40, 45, 50, 55, 59, 64];
for (let i = 0; i < 12; i++) {
  SCHEMA[`open${i}`] = number(
    `String ${i + 1} open MIDI pitch`,
    "Tuning",
    standard[i] ?? Math.min(88, 64 + (i - 5) * 5),
    0,
    91,
  );
  SCHEMA[`enabled${i}`] = bool(`Use string ${i + 1}`, "Tuning", true);
}
for (let i = 0; i < 12; i++)
  SCHEMA[`color${i}`] = {
    label: `Interval ${i} color`,
    group: "Colors",
    value: COLORS[i],
    type: "color",
    options: COLORS,
  };
export const PRESETS = {
  "Guitar · standard": [40, 45, 50, 55, 59, 64],
  "Guitar · Drop D": [38, 45, 50, 55, 59, 64],
  "Guitar · DADGAD": [38, 45, 50, 55, 57, 62],
  "Guitar · 7 strings": [35, 40, 45, 50, 55, 59, 64],
  "Guitar · 8 strings": [30, 35, 40, 45, 50, 55, 59, 64],
  "Bass · 4 strings": [28, 33, 38, 43],
  "Bass · 5 strings": [23, 28, 33, 38, 43],
  "Bass · 6 strings": [23, 28, 33, 38, 43, 48],
};
export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? `n-${Date.now()}-${Math.random()}`;
// A dense project contains over 1,600 small objects. Copy the ordinary
// project data directly, keeping shared references within the copy and
// allowing every draft to be edited independently. Delegate unusual values
// to structuredClone so extension data keeps its native semantics.
const useNativeClone = Symbol();
function copyProjectData(source, seen) {
  if (seen.has(source)) return seen.get(source);
  const array = Array.isArray(source);
  if (!array && Object.getPrototypeOf(source) !== Object.prototype) throw useNativeClone;
  const copy = array ? new Array(source.length) : {};
  seen.set(source, copy);
  for (const key of Object.keys(source)) {
    if (key === "__proto__") throw useNativeClone;
    const value = source[key];
    if (typeof value === "function" || typeof value === "symbol") throw useNativeClone;
    copy[key] = value && typeof value === "object" ? copyProjectData(value, seen) : value;
  }
  return copy;
}
export function clone(value) {
  if (value?.version === 2 && Array.isArray(value.events)) {
    try { return copyProjectData(value, new Map()); }
    catch (error) { if (error !== useNativeClone) throw error; }
  }
  return structuredClone(value);
}
export function defaultSettings() {
  return { ...Object.fromEntries(
    Object.entries(SCHEMA).map(([id, def]) => [id, def.value]),
  ), practiceRanges: defaultPracticeRanges() };
}
export const defaultPracticeRanges = () => Array.from({ length: 12 }, () => ({ min: 0, max: 36 }));
export const defaultPracticeOptions = () => ({
  keyRandom: false, modeRandom: false,
  countRandom: false, countMin: 4, countMax: 16,
  stringIds: Array.from({ length: 12 }, (_, index) => `s${index}`),
  stringsRandom: false, stringsMin: 1, stringsMax: 6,
  notesPerString: 0, notesPerStringRandom: false,
  notesPerStringMin: 1, notesPerStringMax: 4,
});
export function practiceOptionsProblem(options) {
  const labels = {keyRandom:'Random key', modeRandom:'Random scale', countRandom:'Random count', stringsRandom:'Random strings', notesPerStringRandom:'Random group size', countMin:'Fewest notes', countMax:'Most notes', stringsMin:'Fewest strings', stringsMax:'Most strings', notesPerString:'Notes per string', notesPerStringMin:'Fewest per string', notesPerStringMax:'Most per string'};
  if (!options || typeof options !== "object" || Array.isArray(options))
    return "Practice options must be an object.";
  for (const key of ["keyRandom", "modeRandom", "countRandom", "stringsRandom", "notesPerStringRandom"])
    if (typeof options[key] !== "boolean") return `${labels[key]} must be on or off.`;
  for (const [key, min, max] of [
    ["countMin", 1, 64], ["countMax", 1, 64],
    ["stringsMin", 1, 12], ["stringsMax", 1, 12],
    ["notesPerString", 0, 16], ["notesPerStringMin", 1, 16], ["notesPerStringMax", 1, 16],
  ]) if (!Number.isInteger(options[key]) || options[key] < min || options[key] > max)
    return `${labels[key]} must be a whole number from ${min} to ${max}.`;
  for (const name of ["count", "strings", "notesPerString"])
    if (options[`${name}Min`] > options[`${name}Max`])
      return `${labels[name+'Min']} cannot exceed ${labels[name+'Max'].toLowerCase()}.`;
  if (!Array.isArray(options.stringIds) || !options.stringIds.length ||
      options.stringIds.length > 12 || new Set(options.stringIds).size !== options.stringIds.length ||
      options.stringIds.some(id => typeof id !== "string" || !/^s(?:[0-9]|1[01])$/.test(id)))
    return "Choose at least one practice string, without duplicates.";
  if (options.ladder !== undefined) return ladderProblem(options.ladder);
  return null;
}
export function emptyEvent(kind = "chord", duration = 384) {
  return {
    id: uid(),
    kind,
    duration,
    notes: [],
    locked: false,
    picking: "free",
    fingers: "p i m a",
    interpretation: null,
  };
}
export function defaultProject() {
  return {
    version: 2,
    generatorVersion: GENERATOR_VERSION,
    title: "A little movement",
    settings: defaultSettings(),
    practice: defaultPracticeOptions(),
    randomize: Object.fromEntries(
      Object.keys(SCHEMA).map((id) => [id, ["seed", "restRate"].includes(id)]),
    ),
    randomPattern: true,
    events: [],
    selectedId: null,
  };
}
/** Display numbering follows the drawn neck: top string is 1 (high E on guitar).
 * Physical IDs and saved range indices retain their original order. */
export function stringNumber(settings, idOrIndex) {
  const index = typeof idOrIndex === 'string' ? Number(idOrIndex.slice(1)) : idOrIndex;
  return settings.stringCount - index;
}
export function stringsOf(s) {
  return Array.from({ length: s.stringCount }, (_, i) => ({
    id: `s${i}`,
    index: i,
    open: s[`open${i}`],
    enabled: s[`enabled${i}`],
  }));
}
export function midiOf(note, s) {
  const index = Number(note.stringId.slice(1));
  return s[`open${index}`] + note.fret;
}
export function namedNotes(event, s, candidates) {
  const exact =
    event?.kind === "chord"
      ? (candidates ?? recognize(event.notes.map((n) => midiOf(n, s)))).filter(
          (c) => c.exact,
        )
      : [];
  const chord =
    exact.find((c) => `${c.root}:${c.suffix}` === event.interpretation) ??
    exact[0];
  return (event?.notes ?? []).map((n) => ({
    ...n,
    midi: midiOf(n, s),
    name: spellChordPitch(midiOf(n, s), chord, s, n.spelling),
  }));
}
export function createNote(stringId, fret) {
  return { id: uid(), stringId, fret };
}
export function settingsProblem(s) {
  if (!Array.isArray(s.practiceRanges) || s.practiceRanges.length !== 12 ||
      s.practiceRanges.some(r => !r || !Number.isInteger(r.min) || !Number.isInteger(r.max) ||
        r.min < 0 || r.max > 36 || r.min > r.max))
    return "Each string practice range needs a first and last physical fret between 0 and 36, in order.";
  for (const [key, def] of Object.entries(SCHEMA)) {
    const value = s[key];
    if (
      def.type === "number" &&
      (!Number.isFinite(value) ||
        !Number.isInteger(value) ||
        value < def.min ||
        value > def.max)
    )
      return `${def.label} must be an integer between ${def.min} and ${def.max}.`;
    if (def.type === "checkbox" && typeof value !== "boolean")
      return `${def.label} must be on or off.`;
    if (def.type === "select" && !def.options.includes(value))
      return `${def.label} is not a supported value.`;
    if (def.type === "color" && !/^#[0-9a-f]{6}$/i.test(value))
      return `${def.label} needs a six-digit hex color.`;
  }
  if (s.tonicSpelling !== "auto" && parseNote(s.tonicSpelling)?.pc !== s.tonic)
    return "Tonic spelling must name the chosen tonic pitch.";
  if (s.capo > s.fretCount) return "Capo cannot be beyond the last fret.";
  if (s.fretMin > s.fretMax || s.fretMax > s.fretCount)
    return "Visible fret window must fit the instrument.";
  if (s.lowPitch > s.highPitch)
    return "Lowest pitch cannot exceed highest pitch.";
  return null;
}
export function validateProject(p) {
  if (!p || p.version !== 2 || p.generatorVersion !== GENERATOR_VERSION)
    throw Error(
      "Unsupported project version. Export from a supported ToneDef version.",
    );
  if (typeof p.title !== "string" || p.title.length > 120)
    throw Error("Project title must contain at most 120 characters.");
  const problem = settingsProblem(p.settings ?? {});
  if (problem) throw Error(problem);
  // Missing options remain legal for direct callers holding older v2 projects.
  // Imports add defaults; validation never mutates its input.
  if (p.practice !== undefined) {
    const practiceProblem = practiceOptionsProblem(p.practice);
    if (practiceProblem) throw Error(practiceProblem);
  }
  if (!Array.isArray(p.events) || p.events.length > MAX_EVENTS)
    throw Error(`A project can contain at most ${MAX_EVENTS} events.`);
  if (typeof p.randomPattern !== "boolean")
    throw Error("Invalid pattern randomization flag.");
  for (const id of Object.keys(SCHEMA))
    if (typeof p.randomize?.[id] !== "boolean")
      throw Error(`Missing randomization flag: ${id}`);
  const ids = new Set();
  const noteIds = new Set();
  for (const e of p.events) {
    if (
      typeof e.id !== "string" ||
      !/^[A-Za-z0-9_.:-]{1,120}$/.test(e.id) ||
      ids.has(e.id)
    )
      throw Error("Events need unique IDs.");
    ids.add(e.id);
    if (
      !["chord", "melody", "rest"].includes(e.kind) ||
      !Number.isInteger(e.duration) ||
      e.duration < 1 ||
      e.duration > 1536
    )
      throw Error("Invalid event type or duration.");
    if (
      typeof e.locked !== "boolean" ||
      !["free", "up", "down", "fingers", "alternate"].includes(e.picking) ||
      typeof e.fingers !== "string" ||
      !/^[pima ]{1,20}$/.test(e.fingers)
    )
      throw Error("Invalid picking or event lock.");
    if (
      e.interpretation !== null &&
      (typeof e.interpretation !== "string" || e.interpretation.length > 80)
    )
      throw Error("Invalid chord interpretation.");
    if (
      !Array.isArray(e.notes) ||
      e.notes.length > 12 ||
      (e.kind === "melody" && e.notes.length > 1) ||
      (e.kind === "rest" && e.notes.length)
    )
      throw Error("Too many notes for this event.");
    // At most twelve physical strings. One bit per string avoids building
    // a separate Set for every chord on every edit.
    let used = 0;
    for (const n of e.notes) {
      if (
        typeof n.id !== "string" ||
        !/^[A-Za-z0-9_.:-]{1,120}$/.test(n.id) ||
        noteIds.has(n.id)
      )
        throw Error("Notes need unique IDs.");
      noteIds.add(n.id);
      const stringIndex = typeof n.stringId === "string" && /^s(?:[0-9]|1[01])$/.test(n.stringId)
        ? Number(n.stringId.slice(1)) : -1;
      if (
        stringIndex < 0 ||
        stringIndex >= p.settings.stringCount ||
        !Number.isInteger(n.fret) ||
        n.fret < p.settings.capo ||
        n.fret > p.settings.fretCount
      )
        throw Error("A note lies outside the instrument.");
      const stringBit = 1 << stringIndex;
      if (used & stringBit)
        throw Error("A chord can sound only one fret on each string.");
      used |= stringBit;
      if (
        n.spelling !== undefined &&
        parseNote(n.spelling)?.midi !== midiOf(n, p.settings)
      )
        throw Error("Note spelling must match its sounding pitch.");
    }
  }
  if (p.selectedId !== null && !ids.has(p.selectedId))
    throw Error("Selected event does not exist.");
  return p;
}
export function importProject(text) {
  if (text.length > 500000) throw Error("Project file exceeds 500 KB.");
  return readParsedProject(JSON.parse(text));
}
// Consume a freshly decoded JSON object. Both project files and history
// backups need exactly the same in-place migration and validation.
export function readParsedProject(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw Error("Project JSON must contain a project object.");
  if (raw.version === 1) {
    raw.version = 2;
    raw.generatorVersion = 1;
    raw.settings = { ...defaultSettings(), ...raw.settings };
    raw.randomize = { ...defaultProject().randomize, ...raw.randomize };
    raw.randomPattern ??= true;
    raw.events = raw.events.map((e) => ({
      ...e,
      locked: e.locked ?? false,
      picking: e.picking ?? "free",
      fingers: e.fingers ?? "p i m a",
      interpretation: e.interpretation ?? null,
    }));
    raw.selectedId ??= raw.events[0]?.id ?? null;
  }
  // Add only the new optional field; malformed existing fields still fail.
  if (raw.version === 2 && !Object.hasOwn(raw, "practice")) raw.practice = defaultPracticeOptions();
  if (raw.version === 2 && raw.settings && raw.randomize) {
    if (!Object.hasOwn(raw.settings, "practiceRanges")) raw.settings.practiceRanges = defaultPracticeRanges();
    if (!Object.hasOwn(raw.settings, "melodicContour")) raw.settings.melodicContour = "random";
    if (!Object.hasOwn(raw.randomize, "melodicContour")) raw.randomize.melodicContour = false;
    for (const [id, value] of [["sequencePattern", "free"], ["rhythmPattern", "steady"]]) {
      if (!Object.hasOwn(raw.settings, id)) raw.settings[id] = value;
      if (!Object.hasOwn(raw.randomize, id)) raw.randomize[id] = false;
    }
  }
  return validateProject(raw);
}
export function positionChoices(s, all = false) {
  return stringsOf(s).flatMap((string) => {
    if (!all && !string.enabled) return [];
    const result = [];
    for (let fret = s.capo; fret <= s.fretCount; fret++) {
      const range = s.practiceRanges[string.index];
      if (!all && (fret < range.min || fret > range.max)) continue;
      const open = fret === s.capo;
      if (
        !all &&
        (fret < s.fretMin || fret > s.fretMax) &&
        !(open && s.allowOpen)
      )
        continue;
      if (!all && open && !s.allowOpen) continue;
      const midi = string.open + fret;
      if (
        !all &&
        (midi < s.lowPitch ||
          midi > s.highPitch ||
          (s.inKey && !(s.keyMask & (1 << mod(midi)))))
      )
        continue;
      result.push({ stringId: string.id, fret, midi });
    }
    return result;
  });
}
export function editPosition(p, stringId, fret, keyTool = false) {
  const next = clone(p),
    s = next.settings;
  const pc = mod(s[`open${Number(stringId.slice(1))}`] + fret);
  if (keyTool) {
    s.keyMask ^= 1 << pc;
    return next;
  }
  let event = next.events.find((e) => e.id === next.selectedId);
  // Generation may select a different kind without changing fixed settings.
  // An explicit edit follows that event, just like selecting its timeline card.
  if (event && event.kind !== "rest" && !(s.editorMode === "melody" && s.append))
    s.editorMode = event.kind;
  if (s.editorMode === "melody" && s.append) {
    if (next.events.length >= MAX_EVENTS)
      throw Error(`Maximum ${MAX_EVENTS} events reached.`);
    event = emptyEvent("melody", s.duration);
    next.events.push(event);
    next.selectedId = event.id;
  } else if (!event) {
    event = emptyEvent(s.editorMode, s.duration);
    next.events.push(event);
    next.selectedId = event.id;
  }
  if (event.locked) throw Error("Unlock this event before editing its notes.");
  if (event.kind === "rest") event.kind = s.editorMode;
  if (event.kind !== s.editorMode)
    throw Error(
      `This is a ${event.kind} event. Select its editor mode or add a new event.`,
    );
  const existing = event.notes.find(
    (n) => n.stringId === stringId && n.fret === fret,
  );
  if (existing) event.notes = event.notes.filter((n) => n.id !== existing.id);
  else if (event.kind === "chord")
    event.notes = [
      ...event.notes.filter((n) => n.stringId !== stringId),
      createNote(stringId, fret),
    ];
  else event.notes = [createNote(stringId, fret)];
  event.interpretation = null;
  event.picking = s.picking;
  event.fingers = s.fingerPattern;
  return validateProject(next);
}
// A locally convenient fret can consume the only string for another pitch.
// Solve the whole voicing, minimizing total fret movement, then string changes.
// Work in physical string order so ties never depend on the order of entry.
function refinger(notes, before, after) {
  const strings = stringsOf(after);
  const ordered = notes.toSorted((a, b) =>
    Number(a.stringId.slice(1)) - Number(b.stringId.slice(1)));
  const choices = ordered.map(note => {
    const midi = midiOf(note, before);
    return strings.flatMap(string => {
      const fret = midi - string.open;
      if (fret < after.capo || fret > after.fretCount) return [];
      const cost = Math.abs(fret - note.fret) * (notes.length + 1)
        + Number(note.stringId !== string.id);
      return [{ stringId: string.id, fret, bit: 1 << string.index, cost }];
    }).sort((a, b) => a.cost - b.cost);
  });

  // Ignoring collisions gives a cheap lower bound. If every note's nearest
  // position is usable, the first complete path already meets that bound.
  const lowerBound = [];
  lowerBound[notes.length] = 0;
  for (let row = notes.length - 1; row >= 0; row--)
    lowerBound[row] = (choices[row][0]?.cost ?? Infinity) + lowerBound[row + 1];

  // Each set bit represents one assigned note, so the mask alone determines
  // the next row. At most 2^12 masks, each with at most 12 transitions.
  const costs = new Array(1 << strings.length);
  const best = new Array(costs.length);
  function solve(row, used) {
    if (row === notes.length) return 0;
    if (costs[used] !== undefined) return costs[used];
    let minimum = Infinity;
    for (const choice of choices[row]) {
      if (choice.cost + lowerBound[row + 1] >= minimum) break;
      if (used & choice.bit) continue;
      const cost = choice.cost + solve(row + 1, used | choice.bit);
      if (cost < minimum) {
        minimum = cost;
        best[used] = choice;
      }
    }
    costs[used] = minimum;
    return minimum;
  }
  if (notes.length > strings.length || solve(0, 0) === Infinity) {
    const pitches = ordered.map(note => spellPitch(midiOf(note, before), before));
    throw Error(
      `Cannot preserve ${pitches.join(", ")} on separate strings with this tuning and capo. The project is unchanged.`,
    );
  }
  let used = 0;
  for (const note of ordered) {
    const choice = best[used];
    note.stringId = choice.stringId;
    note.fret = choice.fret;
    used |= choice.bit;
  }
}

function outsideInstrument(note, settings) {
  return Number(note.stringId.slice(1)) >= settings.stringCount ||
    note.fret < settings.capo || note.fret > settings.fretCount;
}

export function reconcileInstrument(p, settings, policy = "positions") {
  const error = settingsProblem(settings);
  if (error) throw Error(error);
  const next = clone({ ...p, settings });
  const changesPitch = note => midiOf(note, p.settings) !== midiOf(note, settings);
  for (const event of next.events) {
    if (!event.notes.some(n => outsideInstrument(n, settings) || changesPitch(n)))
      continue;
    if (event.locked)
      throw Error("An instrument change would alter a locked event. Unlock it first.");
    if (policy === "pitches") {
      refinger(event.notes, p.settings, settings);
    } else {
      for (const note of event.notes)
        if (changesPitch(note)) delete note.spelling;
      event.interpretation = null;
    }
  }
  return validateProject(next);
}
export function instrumentImpact(p, s) {
  return p.events
    .flatMap((e) =>
      e.notes.map((n) => ({
        old: midiOf(n, p.settings),
        new: midiOf(n, s),
        invalid: outsideInstrument(n, s),
      })),
    )
    .filter((n) => n.old !== n.new || n.invalid);
}
function eventFromFrets(p, frets, duration = 384) {
  const event = emptyEvent("chord", duration);
  event.notes = frets.flatMap((fret, i) =>
    fret === null ? [] : [createNote(`s${i}`, fret)],
  );
  return event;
}
export function example(name = "progression") {
  const p = defaultProject();
  if (name === "compare") {
    p.title = "One fret. A different feeling.";
    p.events = [
      eventFromFrets(p, [null, 3, 2, 0, 1, 0]),
      eventFromFrets(p, [null, 3, 1, 0, 1, null]),
    ];
  } else if (name === "melody") {
    p.title = "A minor · a small conversation";
    p.settings.tonic = 9;
    p.settings.keyMask = maskFor(9, SCALE_DEFS[5].intervals);
    p.settings.editorMode = "melody";
    p.settings.generationType = "melody";
    p.settings.duration = 48;
    p.settings.eventCount = 8;
    p.events = [5, 8, 7, 5, 5, 7, 8, 5].map((fret) => {
      const e = emptyEvent("melody", 48);
      e.notes = [createNote("s5", fret)];
      return e;
    });
  } else if (name === "bass") {
    p.title = "Bass · root, third, fifth";
    Object.assign(p.settings, {
      stringCount: 4,
      open0: 28,
      open1: 33,
      open2: 38,
      open3: 43,
      tonic: 0,
      editorMode: "melody",
      generationType: "arpeggio",
      duration: 96,
      eventCount: 8,
      fingerPattern: "i m",
      picking: "fingers",
    });
    p.events = [
      [1, 3],
      [2, 2],
      [3, 0],
      [3, 5],
      [3, 0],
      [2, 2],
      [1, 3],
      [1, 3],
    ].map(([string, fret]) => {
      const e = emptyEvent("melody", 96);
      e.notes = [createNote(`s${string}`, fret)];
      e.picking = "fingers";
      e.fingers = "i m";
      return e;
    });
  } else {
    p.events = [
      eventFromFrets(p, [null, 3, 2, 0, 1, 0]),
      eventFromFrets(p, [null, 0, 2, 2, 1, 0]),
      eventFromFrets(p, [1, 3, 3, 2, 1, 1]),
      eventFromFrets(p, [3, 2, 0, 0, 0, 3]),
    ];
  }
  p.selectedId = p.events[0].id;
  return validateProject(p);
}
export function tabExport(p) {
  const s = p.settings,
    lines = [
      `ToneDef — ${p.title}`,
      `Quarter-note tempo: ${s.tempo}; meter: ${s.meter}; absolute physical frets; capo ${s.capo}`,
      `Time unit: ${PPQ} ticks / quarter; each column is one event.`,
      ...stringsOf(s)
        .reverse()
        .map(
          (string) =>
            `${spellPitch(string.open, s).padEnd(5)} |` +
            p.events
              .map((e) => {
                const note = e.notes.find((n) => n.stringId === string.id);
                return String(note ? note.fret : "–").padStart(4);
              })
              .join("|") +
            "|",
        ),
      `ticks |${p.events.map((e) => String(e.duration).padStart(4)).join("|")}|`,
      `pick  |${p.events.map((e) => e.picking.slice(0, 4).padStart(4)).join("|")}|`,
    ];
  return lines.join("\n");
}
export class History {
  constructor(p) {
    this.project = p;
    this.past = [];
    this.future = [];
  }
  commit(next) {
    validateProject(next);
    // If even one extension field cannot be copied, leave both stacks and
    // the current project intact.
    const incoming = clone(next);
    const previous = clone(this.project);
    this.past.push(previous);
    if (this.past.length > 80) this.past.shift();
    this.project = incoming;
    this.future = [];
  }
  undo() {
    if (!this.past.length) return;
    this.future.push(this.project);
    this.project = this.past.pop();
  }
  redo() {
    if (!this.future.length) return;
    this.past.push(this.project);
    this.project = this.future.pop();
  }
}
