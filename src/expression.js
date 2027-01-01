import { Player } from './audio.js';
import { midiOf } from './model.js';

export function bendAmount(distance) {
  return Math.min(2, Math.abs(distance) / 40);
}

// Interpolate actual fret centers, including a capo or a gap in the visible range.
export function slidePitch(points, x) {
  const sorted = [...points].sort((a, b) => a.x - b.x);
  if (!sorted.length) return null;
  if (x <= sorted[0].x) return sorted[0].midi;
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1], b = sorted[i];
    if (x <= b.x) return a.midi + (b.midi - a.midi) * (x - a.x) / Math.max(1, b.x - a.x);
  }
  return sorted.at(-1).midi;
}

export function installExpression({ settings, tool, blocked, describe, error, hideHelp, onPitch = () => {}, onAttack = () => {}, beforeStart = () => {}, simple = () => false, allowChord = () => false }) {
  // A touch owns its oscillator, timer, slide origin and highlight. There is
  // only one keyboard gesture and only one answer per challenge.
  const active = new Map(), suppressed = new WeakMap();
  const player = new Player(undefined, undefined, () => cancel());
  const output = () => document.querySelector('#expression-readout');
  const held = g => active.get(g.pointer) === g;
  function show(g) {
    if (g.lastPitch !== Math.round(g.pitch)) {
      g.lastPitch = Math.round(g.pitch);
      onPitch(g.pitch);
    }
    const closest = g.points.reduce((best,p) => Math.abs(p.midi-g.pitch)<Math.abs(best.midi-g.pitch)?p:best);
    const next = g.mode === 'bend' ? g.button : closest.button;
    if (g.marked !== next) {
      g.marked?.classList.remove('sounding');
      next.classList.add('sounding');
      g.marked = next;
    }
    const readout = output();
    if (readout) {
      const cents = Math.round((g.pitch - g.base) * 100);
      const style = g.mode ? `${g.mode} ${cents >= 0 ? '+' : ''}${cents} cents` : 'Pluck';
      const pitches = [...active.values()].map(n => describe(Math.round(n.pitch))).join(' · ');
      const text = pitches + (simple() ? '' : ' · '+style) + (settings().volume === 0 ? ' · muted' : '');
      if (readout.textContent !== text) readout.textContent = text;
    }
    g.voice?.pitch(g.pitch);
  }
  function finish(g, cancelled = false) {
    if (!g || !held(g)) return;
    active.delete(g.pointer);
    clearTimeout(g.timer);
    g.voice?.release();
    if (g.mode || cancelled || g.keyboard) suppressed.set(g.button, performance.now()+700);
    if (!g.keyboard && g.button.hasPointerCapture(g.pointer)) g.button.releasePointerCapture(g.pointer);
    g.marked?.classList.remove('sounding');
    if (active.size) {
      show([...active.values()].at(-1));
    } else {
      if (cancelled || !g.voice) player.stop();
      document.querySelector('#fretboard')?.classList.remove('expressing');
      if (output() && !simple()) output().textContent += cancelled ? ' · cancelled' : ' · released';
    }
  }
  function cancel() {
    for (const gesture of [...active.values()]) finish(gesture, true);
  }
  const stop = () => { cancel(); player.stop(); };
  function start(button, pointer, x, y, keyboard = false) {
    const s = settings(), [stringId, fret] = button.dataset.pos.split(':');
    if (active.size >= 4 || [...active.values()].some(g => g.stringId === stringId)) return;
    const chord = active.size > 0;
    if (!chord) beforeStart();
    const points = [...button.closest('.string-row').querySelectorAll('[data-pos]')].map(n => {
      const r = n.getBoundingClientRect(), f = Number(n.dataset.pos.split(':')[1]);
      return { x:r.x + r.width/2, midi:midiOf({stringId, fret:f}, s), button:n };
    });
    const base = midiOf({stringId, fret:Number(fret)}, s);
    const g = { stringId, button, pointer, x, y, points, base, pitch:base, mode:'', keyboard };
    active.set(pointer,g);
    if (!chord) onAttack(base, stringId);
    hideHelp();
    document.querySelector('#fretboard')?.classList.add('expressing');
    show(g);
    player.hold(base, s, chord).then(voice => {
      if (!held(g)) { voice?.release(); return; }
      g.voice = voice;
      voice?.pitch(g.pitch);
    }).catch(e => {
      if (held(g)) { finish(g,true); error(e.message); }
    });
    g.timer = setTimeout(()=>finish(g,true),20000);
    return g;
  }
  document.addEventListener('pointerdown', e => {
    const button = e.target.closest?.('.fret');
    if (!button || button.disabled || e.button !== 0 || blocked() || tool() === 'key' || !settings().audition) return;
    if (simple() && document.body.classList.contains('swipe-neck')) return;
    if (e.isPrimary) cancel();
    else if (!active.size || e.pointerType !== 'touch' || active.has('key') || !allowChord()) return;
    suppressed.delete(button);
    if (start(button,e.pointerId,e.clientX,e.clientY)) button.setPointerCapture(e.pointerId);
  });
  document.addEventListener('pointermove', e => {
    const g = active.get(e.pointerId);
    if (!g) return;
    const dx = e.clientX-g.x, dy = e.clientY-g.y;
    if (!g.mode && Math.hypot(dx,dy)<8) return;
    g.mode ||= Math.abs(dy) > Math.abs(dx)*1.3 ? 'bend' : 'slide';
    e.preventDefault(); hideHelp();
    const origin = g.points.find(p=>p.button===g.button).x;
    g.pitch = g.mode === 'bend' ? g.base+bendAmount(dy) : slidePitch(g.points,origin+dx);
    show(g);
  }, {passive:false});
  document.addEventListener('pointerup', e=>finish(active.get(e.pointerId)));
  for (const type of ['pointercancel','lostpointercapture']) document.addEventListener(type, e=>{
    finish(active.get(e.pointerId),true);
  });
  document.addEventListener('click', e=>{
    const button = e.target.closest?.('.fret');
    if (button && performance.now()<suppressed.get(button)) {
      e.preventDefault(); e.stopImmediatePropagation(); suppressed.delete(button);
    }
  },true);
  document.addEventListener('keydown', e=>{
    if (e.key === 'Escape') { stop(); return; }
    const button = e.target.closest?.('.fret');
    if (!button || button.disabled || blocked() || tool() !== 'explore' || !settings().audition) return;
    const g = active.get('key');
    if (['Space','Enter'].includes(e.code)) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) { cancel(); start(button,'key',0,0,true); }
    } else if (g && e.key.startsWith('Arrow')) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (['ArrowUp','ArrowDown'].includes(e.key)) {
        g.mode = 'bend';
        g.pitch = Math.max(g.base,Math.min(g.base+2,g.pitch+(e.key === 'ArrowUp' ? .25 : -.25)));
      } else {
        g.mode = 'slide';
        const direction = (e.key==='ArrowRight' ? 1 : -1) * (settings().leftHanded ? -1 : 1);
        g.pitch = Math.max(Math.min(...g.points.map(p=>p.midi)),Math.min(Math.max(...g.points.map(p=>p.midi)),g.pitch+direction));
      }
      show(g);
    }
  },true);
  document.addEventListener('keyup', e=>{
    if (active.has('key') && ['Space','Enter'].includes(e.code)) {
      e.preventDefault(); e.stopImmediatePropagation(); finish(active.get('key'));
    }
  },true);
  window.addEventListener('blur',stop);
  window.addEventListener('pagehide',stop);
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) stop(); });
  return {cancel, stop, audition: midi => player.audition([midi],settings())};
}
