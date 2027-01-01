import { midiOf, PPQ } from "./model.js";
import { frequency } from "./theory.js";
import { instrument, pluck } from "./timbre.js";
export function playbackPlan(project, {from = 0, to = project.events.length - 1, countIn = false, response = false} = {}) {
  const s = project.settings,
    secondsPerTick = 60 / s.tempo / PPQ;
  if (project.events.length && (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > to || to >= project.events.length))
    throw Error('Choose a passage inside the pattern.');
  let tick = 0;
  const events = project.events.map((event, index) => {
    const start = tick * secondsPerTick;
    const duration = event.duration * secondsPerTick;
    tick += event.duration;
    let notes = [...event.notes].sort(
      (a, b) => Number(a.stringId.slice(1)) - Number(b.stringId.slice(1)),
    );
    const stroke =
      event.picking === "alternate"
        ? index % 2
          ? "up"
          : "down"
        : event.picking;
    if (stroke === "up") notes.reverse();
    return {
      id: event.id,
      index,
      start,
      duration,
      stroke,
      notes: notes.map((n, i) => ({
        stringId: n.stringId,
        midi: midiOf(n, s),
        offset: event.kind === "chord" && stroke !== "fingers"
          ? Math.min(0.025, duration / (notes.length + 1)) * i
          : 0,
      })),
    };
  });
  const selected = events.slice(from,to + 1);
  let passageTicks = 0;
  const passage = selected.map((event,i) => {
    const start=passageTicks * secondsPerTick;
    passageTicks += project.events[from+i].duration;
    return {...event,start,phase:response?'listen':'play'};
  });
  const passDuration = passageTicks * secondsPerTick;
  const [beats, unit] = s.meter.split("/").map(Number),
    barTicks = (beats * PPQ * 4) / unit,
    beatTicks = unit === 8 && beats % 3 === 0 ? PPQ * 1.5 : (PPQ * 4) / unit;
  return {
    events: response ? [...passage,...passage.map(event => ({...event,start:event.start+passDuration,notes:[],phase:'answer'}))] : passage,
    duration: passDuration * (response ? 2 : 1),
    passDuration,
    countIn: countIn && passage.length ? barTicks * secondsPerTick : 0,
    response,
    barTicks,
    beatUnitTicks: (PPQ * 4) / unit,
    beatTicks,
    secondsPerTick,
  };
}
function holdGain(envelope, at, fallback) {
  if (typeof envelope.cancelAndHoldAtTime === "function") {
    envelope.cancelAndHoldAtTime(at);
  } else {
    // Older engines only expose the current level. A quick tap can have
    // a release in the future. Approach the level without a sudden jump.
    const level = Math.max(0.0001, envelope.value || fallback);
    envelope.cancelScheduledValues(at);
    envelope.linearRampToValueAtTime(level, at);
  }
}

// Keep simultaneous voices at a similar perceived level to one note.
const outputLevel = (settings, count = 1) =>
  (settings.volume / 100) * 0.22 / Math.sqrt(Math.max(1, count));

export class Player {
  constructor(onStep = () => {}, onStop = () => {}, onInterrupt = () => {}) {
    this.onInterrupt = onInterrupt;
    this.onStep = onStep;
    this.onStop = onStop;
    this.context = null;
    this.voices = new Set();
    this.timer = null;
    this.running = false;
    this.revision = 0;
  }
  async ready() {
    if (!this.context || this.context.state === 'closed') {
      const ctx = this.context = new AudioContext();
      ctx.onstatechange = () => {
        if (ctx !== this.context || ctx.state === 'running' || (!this.running && !this.voices.size)) return;
        // Interrupted contexts can resume on their own. Retire queued work
        // now so it cannot start unexpectedly after a call or app switch.
        this.stop();
        this.onInterrupt();
      };
    }
    const ctx = this.context, revision = this.revision;
    try {
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') await ctx.resume();
    } catch (error) {
      if (revision !== this.revision) return;
      throw error;
    }
    if (revision === this.revision && ctx.state !== 'running') throw Error('Audio paused. Tap Play when ready.');
  }
  voice(midi, start, duration, volume, wave = "guitar", held = false, stroke) {
    if (volume <= 0 || duration <= 0) return;
    const ctx = this.context,
      osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.frequency.value = frequency(midi);
    gain.gain.setValueAtTime(0, start);
    let filter;
    if (wave === "guitar" || wave === "bass") {
      filter = pluck(ctx, osc, gain.gain, { wave, stroke, start, duration, volume, held });
    } else {
      osc.type = wave;
      gain.gain.linearRampToValueAtTime(volume, start + Math.min(0.012, duration / 4));
      gain.gain.setValueAtTime(volume, start + duration * 0.65);
    }
    // Exponential ramps cannot end at zero. Finish with a short linear
    // ramp so the trailing cleanup time never leaks into the next rest.
    const fade = Math.min(0.002, duration * 0.01);
    gain.gain.exponentialRampToValueAtTime(volume * 0.001, start + duration - fade);
    gain.gain.linearRampToValueAtTime(0, start + duration);
    if (filter) osc.connect(filter).connect(gain).connect(ctx.destination);
    else osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + Math.min(0.03, duration * 0.1));
    const node = { osc, gain, start };
    this.voices.add(node);
    osc.onended = () => {
      osc.disconnect();
      filter?.disconnect();
      gain.disconnect();
      this.voices.delete(node);
    };
    let released = false;
    return {
      pitch: (nextMidi) => {
        if (released || !this.voices.has(node) || !Number.isFinite(nextMidi)) return;
        const pitch = Math.max(0, Math.min(129, nextMidi));
        osc.frequency.setTargetAtTime(frequency(pitch), ctx.currentTime, 0.008);
        // Moving the cutoff in cents preserves its independent decay ramp.
        filter?.detune.setTargetAtTime((pitch - midi) * 100, ctx.currentTime, 0.008);
      },
      release: () => {
        if (released || !this.voices.has(node)) return;
        released = true;
        const at = Math.max(ctx.currentTime, start + 0.16);
        const envelope = gain.gain;
        holdGain(envelope, at, volume);
        envelope.exponentialRampToValueAtTime(0.0001, at + 0.14);
        envelope.linearRampToValueAtTime(0, at + 0.15);
        osc.stop(at + 0.16);
      },
    };
  }
  async hold(midi, settings, simultaneous = false) {
    if (!simultaneous) this.stop();
    const revision = this.revision;
    await this.ready();
    if (revision !== this.revision) return;
    return this.voice(midi, this.context.currentTime + 0.005, 20,
      outputLevel(settings, simultaneous ? 2 : 1), instrument(settings), true, settings.picking);
  }
  async audition(midis, settings) {
    const revision = this.revision;
    await this.ready();
    if (revision !== this.revision) return;
    const start = this.context.currentTime + 0.02, wave = instrument(settings);
    const spacing = settings.picking === "fingers" ? 0 : 0.025;
    const volume = outputLevel(settings, midis.length);
    for (const [index, midi] of midis.entries())
      this.voice(midi, start + index * spacing, 0.65, volume, wave, false, settings.picking);
  }
  async play(project, options) {
    return this.playPlan(playbackPlan(project, options), project.settings);
  }
  async playSequence(midis, settings) {
    const duration = 60 / 90;
    const pitches = midis.filter(midi => Number.isFinite(midi) && midi >= 0 && midi <= 127);
    const plan = {
      events: pitches.map((midi, index) => ({ id: `learn-${index}`, start: index * duration, duration, notes: [{midi, offset: 0}] })),
      duration: pitches.length * duration, beatTicks: PPQ, barTicks: PPQ * 4, secondsPerTick: duration / PPQ,
    };
    return this.playPlan(plan, {...settings, loop: false, metronome: false});
  }
  async playPlan(plan, s) {
    this.stop();
    const revision = this.revision;
    await this.ready();
    if (revision !== this.revision) return;
    if (!plan.events.length || !plan.duration) return;
    this.running = true;
    const wave = instrument(s);
    const countIn = plan.countIn || 0;
    const countStart = this.context.currentTime + 0.07;
    this.origin = countStart + countIn;
    let cursor = 0,
      cycle = 0,
      clickIndex = 0,
      clickCycle = 0,
      countClick = 0,
      lastPosition = "";
    const clickSeconds = plan.beatTicks * plan.secondsPerTick;
    const beatsPerBar = Math.round(plan.barTicks / plan.beatTicks);
    // Index clicks within each turn. Repeated floating-point additions can
    // otherwise slip an extra click in just before a bar or turn boundary.
    const turnDuration = plan.passDuration ?? plan.duration;
    const clicksPerTurn = Math.ceil(turnDuration / clickSeconds - 1e-9);
    const clicksPerCycle = clicksPerTurn * (plan.response ? 2 : 1);
    const pump = () => {
      if (!this.running || revision !== this.revision) return;
      const now = this.context.currentTime,
        horizon = now + 0.12;
      const elapsed = now - this.origin;
      if (!s.loop && elapsed >= plan.duration) {
        this.stop();
        return;
      }
      while (countIn && countClick < beatsPerBar) {
        const start = countStart + countClick * clickSeconds;
        if (start >= horizon) break;
        if (start >= now) this.voice(countClick === 0 ? 96 : 89, start, 0.035, (s.volume/100)*0.1, 'sine');
        countClick++;
      }
      // A stalled tab must never replay a backlog of attacks all at once.
      const cycleIndex = Math.floor(Math.max(0, elapsed) / plan.duration);
      if (cycle < cycleIndex) { cycle = cycleIndex; cursor = 0; }
      if (clickCycle < cycleIndex) { clickCycle = cycleIndex; clickIndex = 0; }
      // Schedule across loop boundaries ahead of the audio clock, never after a loop ends.
      while (s.loop || cycle === 0) {
        const e = plan.events[cursor],
          start = this.origin + cycle * plan.duration + e.start;
        if (start >= horizon) break;
        if (start >= now && e.notes.length) {
          const volume = outputLevel(s, e.notes.length);
          // Even the last string of a fast strum must end before a rest.
          for (const note of e.notes)
            this.voice(note.midi, start + note.offset, (e.duration - note.offset) * 0.82,
              volume, wave, false, e.stroke ?? s.picking);
        }
        if (++cursor === plan.events.length) {
          cursor = 0;
          cycle++;
        }
      }
      if (s.metronome || plan.response)
        while (s.loop || clickCycle === 0) {
          const answer = clickIndex >= clicksPerTurn;
          const beat = clickIndex % clicksPerTurn;
          const start = this.origin + clickCycle * plan.duration +
            (answer ? turnDuration : 0) + beat * clickSeconds;
          if (start >= horizon) break;
          if (start >= now && (s.metronome || answer)) this.voice(
            beat % beatsPerBar === 0 ? 96 : 89,
            start,
            Math.min(0.035, turnDuration - beat * clickSeconds),
            (s.volume / 100) * 0.1,
            "sine",
          );
          if (++clickIndex === clicksPerCycle) {
            clickIndex = 0;
            clickCycle++;
          }
        }
      const position =
        s.loop && elapsed >= 0 ? elapsed % plan.duration : elapsed;
      const beat = elapsed < 0 ? Math.max(0,Math.floor((now-countStart)/clickSeconds)) + 1
        : Math.floor(((position >= (plan.passDuration ?? plan.duration) ? position-plan.passDuration : position) + 1e-9)/clickSeconds) + 1;
      const index = plan.events.findLastIndex((e) => e.start <= position),
        key = cycleIndex + ":" + index + ':' + beat;
      if (key !== lastPosition) {
        lastPosition = key;
        this.onStep(
          plan.events[index]?.id ?? null,
          Math.max(0, position) / plan.duration,
          {phase:elapsed < 0 && countIn ? 'count-in' : plan.events[index]?.phase ?? 'play',beat,beats:beatsPerBar,cycle:cycleIndex + 1},
        );
      }
    };
    pump();
    this.timer = setInterval(pump, 20);
  }
  stop() {
    this.revision++;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.running = false;
    const now = this.context?.currentTime;
    for (const { osc, gain, start } of this.voices) {
      try {
        if (start < now && gain.gain.value > 0) {
          holdGain(gain.gain, now, gain.gain.value);
          gain.gain.linearRampToValueAtTime(0, now + 0.008);
          osc.stop(now + 0.008);
        } else osc.stop();
      } catch {}
    }
    this.voices.clear();
    this.onStep(null, 0);
    this.onStop();
  }
}
