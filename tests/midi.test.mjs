import assert from 'node:assert/strict';
import test from 'node:test';
import { createNote, defaultProject, emptyEvent, MAX_EVENTS, PRESETS, SCHEMA } from '../src/model.js';
import { midiExport } from '../src/midi.js';

function event(duration, positions, picking = 'fingers') {
  const step = emptyEvent(positions.length === 1 ? 'melody' : 'chord', duration);
  step.notes = positions.map(([string, fret]) => createNote(`s${string}`, fret));
  step.picking = picking;
  return step;
}

// Read bytes independently of the writer. Reject invalid lengths, hanging notes,
// unmatched releases, drum messages and unsolicited metadata.
function readFile(bytes) {
  assert.ok(bytes instanceof Uint8Array);
  const buffer = Buffer.from(bytes);
  assert.equal(buffer.toString('ascii', 0, 4), 'MThd');
  assert.equal(buffer.readUInt32BE(4), 6);
  assert.equal(buffer.readUInt16BE(8), 0);
  assert.equal(buffer.readUInt16BE(10), 1);
  const ppq = buffer.readUInt16BE(12);
  assert.ok(ppq > 0 && ppq < 32768);
  assert.equal(buffer.toString('ascii', 14, 18), 'MTrk');
  assert.equal(buffer.readUInt32BE(18), buffer.length - 22);

  let cursor = 22, tick = 0;
  const programs = new Map(), active = new Map(), notes = [], meta = [];
  const read = () => buffer.readUInt8(cursor++);
  const data = () => { const byte = read(); assert.ok(byte < 128); return byte; };
  while (cursor < buffer.length) {
    let delta = 0, count = 0, byte;
    do {
      assert.ok(++count <= 4);
      byte = read();
      delta = delta * 128 + (byte & 127);
    } while (byte >= 128);
    tick += delta;
    const status = read();
    if (status === 0xff) {
      const type = read(), length = data();
      assert.equal(length, { 0x51: 3, 0x58: 4, 0x2f: 0 }[type]);
      meta.push([type, ...Array.from({ length }, read)]);
      if (type === 0x2f) assert.equal(cursor, buffer.length);
      else assert.equal(tick, 0);
      continue;
    }
    const channel = status & 15, command = status >> 4;
    assert.notEqual(channel, 9);
    if (command === 12) {
      assert.equal(tick, 0);
      programs.set(channel, data());
      continue;
    }
    assert.ok(programs.has(channel));
    const pitch = data(), velocity = data();
    if (command === 9) {
      assert.ok(velocity > 0);
      assert.ok(!active.has(channel));
      const note = { channel, pitch, start: tick };
      active.set(channel, note);
      notes.push(note);
    } else {
      assert.equal(command, 8);
      const note = active.get(channel);
      assert.equal(note?.pitch, pitch);
      assert.ok(note.start < tick);
      note.end = tick;
      active.delete(channel);
    }
  }
  assert.equal(active.size, 0);
  assert.deepEqual(meta.map(([type]) => type), [0x51, 0x58, 0x2f]);
  return { ppq, programs, notes, meta, end: tick };
}

test('MIDI encodes written pitches and silence without practice playback options or private data', () => {
  const p = defaultProject();
  Object.assign(p.settings, { tempo: 120, meter: '6/8', capo: 3, open0: 37, loop: true, metronome: true });
  p.events = [emptyEvent('rest', 48), event(32, [[0, 3]]), event(64, [[0, 3]]), event(96, []), emptyEvent('rest', 48)];
  p.selectedId = p.events[2].id;
  const before = structuredClone(p);
  const bytes = midiExport(p);
  assert.deepEqual(p, before);
  const { ppq, notes, meta, end } = readFile(bytes);
  assert.deepEqual(meta[0], [0x51, 0x07, 0xa1, 0x20]); // 500,000 µs per quarter
  assert.deepEqual(meta[1], [0x58, 6, 3, 36, 8]);
  assert.deepEqual(notes, [
    { channel: 0, pitch: 40, start: ppq / 2, end: 5 * ppq / 6 },
    { channel: 0, pitch: 40, start: 5 * ppq / 6, end: 3 * ppq / 2 },
  ]);
  assert.equal(end, 3 * ppq);
  p.title = 'Private practice title';
  p.selectedId = null;
  p.events[1].id = 'my-private-event';
  p.events[1].notes[0].id = 'my-private-note';
  Object.assign(p.settings, { loop: false, metronome: false, seed: 1 });
  assert.deepEqual(midiExport(p), bytes);
});

test('MIDI preserves the 25 ms strum, alternating stroke direction, and fingerpicked unisons', () => {
  const p = defaultProject();
  p.settings.tempo = 120;
  const positions = [[2, 0], [0, 5], [1, 0]];
  p.events = ['alternate', 'alternate', 'fingers', 'up'].map(picking => event(96, positions, picking));
  const { ppq, notes, programs } = readFile(midiExport(p));
  assert.deepEqual([...programs], [[0, 25], [1, 25], [2, 25]]);
  assert.deepEqual(notes.map(n => n.channel), [0,1,2, 2,1,0, 0,1,2, 2,1,0]);
  assert.deepEqual(notes.map(n => n.pitch), [45,45,50, 50,45,45, 45,45,50, 50,45,45]);
  notes.forEach((note, i) => {
    const beat = Math.floor(i / 3);
    const offset = beat === 2 ? 0 : (i % 3) * ppq / 20;
    assert.equal(note.start, beat * ppq + offset);
    assert.equal(note.end, (beat + 1) * ppq);
  });
});

test('MIDI maps instrument presets and encodes every supported meter', () => {
  const p = defaultProject();
  p.events = [event(96, [[0, 0]])];
  p.settings.tempo = 97;
  for (const [name, tuning] of Object.entries(PRESETS)) {
    p.settings.stringCount = tuning.length;
    tuning.forEach((pitch, i) => { p.settings[`open${i}`] = pitch; });
    const { programs, notes } = readFile(midiExport(p));
    assert.equal(programs.get(0), name.startsWith('Bass') ? 33 : 25);
    assert.equal(notes[0].pitch, tuning[0]);
  }
  for (const meter of SCHEMA.meter.options) {
    p.settings.meter = meter;
    const { meta } = readFile(midiExport(p));
    const [beats, unit] = meter.split('/').map(Number);
    const click = unit === 4 ? 24 : meter === '7/8' ? 12 : 36;
    assert.deepEqual(meta[1], [0x58, beats, unit === 4 ? 2 : 3, click, 8]);
    assert.equal(Buffer.from(meta[0].slice(1)).readUIntBE(0, 3), Math.round(60_000_000 / 97));
  }
});

test('MIDI follows custom tuning across waveform, capo and high fret changes', () => {
  const p = defaultProject();
  Object.assign(p.settings, { stringCount: 4, open0: 26, open1: 33, open2: 38, open3: 43, capo: 5 });
  p.events = [event(96, [[3, 24]])];
  for (const waveform of SCHEMA.waveform.options) {
    p.settings.waveform = waveform;
    p.settings.open3 = 43;
    assert.equal(readFile(midiExport(p)).programs.get(3), 33);
    p.settings.open3 = 64;
    assert.equal(readFile(midiExport(p)).programs.get(3), 25);
  }
});

test('MIDI handles 12-string one-tick strokes, maximum length, long silence and pitch limits', () => {
  const p = defaultProject();
  Object.assign(p.settings, { stringCount: 12, open0: 0, open11: 91, fretCount: 36, tempo: 240 });
  const all = Array.from({ length: 12 }, (_, index) => [index, index === 11 ? 36 : 0]);
  p.events = Array.from({ length: MAX_EVENTS }, () => event(1, all, 'down'));
  const { ppq, notes, end, programs } = readFile(midiExport(p));
  assert.equal(notes.length, MAX_EVENTS * 12);
  assert.equal(programs.size, 12);
  assert.equal(notes[0].pitch, 0);
  assert.equal(notes[11].pitch, 127);
  assert.ok(notes.every((n, i) => !i || n.start > notes[i - 1].start));
  assert.equal(end, MAX_EVENTS * ppq / 96);
  p.events = Array.from({ length: MAX_EVENTS }, () => emptyEvent('rest', 1536));
  p.events[0] = event(1536, all);
  p.settings.tempo = 30;
  assert.equal(readFile(midiExport(p)).end, MAX_EVENTS * 16 * ppq);
});

test('MIDI rejects silent and invalid projects without producing corrupt files', () => {
  const p = defaultProject();
  assert.throws(() => midiExport(p), /Add a note/);
  p.events = [emptyEvent('rest'), emptyEvent()];
  assert.throws(() => midiExport(p), /Add a note/);
  p.events = [event(0, [[0, 0]])];
  assert.throws(() => midiExport(p), /duration/);
  p.events = [event(96, [[0, 0]])];
  p.settings.tempo = 0;
  assert.throws(() => midiExport(p), /Tempo/);
});
