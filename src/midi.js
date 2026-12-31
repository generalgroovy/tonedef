import { playbackPlan } from './audio.js';
import { PPQ, validateProject } from './model.js';
import { isBassTuning } from './timbre.js';

// Keep written durations exact. Even a one-tick chord has room for 12 attacks.
const TICKS_PER_PROJECT_TICK = 20;
const MIDI_PPQ = PPQ * TICKS_PER_PROJECT_TICK;

function channelFor({ stringId }) {
  const index = Number(stringId.slice(1));
  // One channel per physical string keeps unisons independent. Skip GM drums.
  return index < 9 ? index : index + 1;
}

// SMF delta times are big-endian groups of seven bits, continuation bit first.
function deltaBytes(ticks) {
  if (!Number.isInteger(ticks) || ticks < 0 || ticks > 0x0fffffff)
    throw Error('This timing cannot be represented in a MIDI file.');
  const bytes = [ticks & 127];
  for (ticks >>>= 7; ticks; ticks >>>= 7) bytes.unshift(128 | (ticks & 127));
  return bytes;
}

/** One pass of the written pattern as a format-0 Standard MIDI File. */
export function midiExport(project) {
  validateProject(project);
  const plan = playbackPlan(project);
  const channels = new Set(plan.events.flatMap(event => event.notes.map(channelFor)));
  if (!channels.size) throw Error('Add a note before exporting MIDI.');

  const [beats, unit] = project.settings.meter.split('/').map(Number);
  const micros = Math.round(60_000_000 / project.settings.tempo);
  const track = [
    0, 0xff, 0x51, 3, micros >>> 16, (micros >>> 8) & 255, micros & 255,
    0, 0xff, 0x58, 4, beats, Math.log2(unit), 24 * plan.beatTicks / PPQ, 8,
  ];
  // Follow the tuning, even with a pure practice tone. GM values are zero based.
  const program = isBassTuning(project.settings) ? 33 : 25; // Finger bass or steel guitar.
  for (const channel of channels) track.push(0, 0xc0 | channel, program);

  let cursor = 0, start = 0;
  function emit(tick, ...message) {
    track.push(...deltaBytes(tick - cursor), ...message);
    cursor = tick;
  }
  for (const event of plan.events) {
    const end = start + project.events[event.index].duration * TICKS_PER_PROJECT_TICK;
    // The playback plan already resolves up/down strokes, alternation and picking.
    for (const note of event.notes) {
      const offset = Math.round(note.offset / plan.secondsPerTick * TICKS_PER_PROJECT_TICK);
      emit(start + offset, 0x90 | channelFor(note), note.midi, 96);
    }
    // End the entire voicing at its written boundary before any new attack.
    for (const note of event.notes) emit(end, 0x80 | channelFor(note), note.midi, 0);
    start = end;
  }
  emit(start, 0xff, 0x2f, 0); // Keep trailing rests in the track length.

  // 14-byte MThd (one track and PPQ timebase), then MTrk and its 32-bit byte count.
  const file = new Uint8Array(22 + track.length);
  file.set([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, MIDI_PPQ >>> 8, MIDI_PPQ & 255,
    0x4d, 0x54, 0x72, 0x6b,
  ]);
  new DataView(file.buffer).setUint32(18, track.length);
  file.set(track, 22);
  return file;
}
