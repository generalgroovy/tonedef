import { makeDetector, pitchTracker } from './pitch.js';

const release = stream => stream?.getTracks().forEach(track => track.stop());
const LIMIT = 180000;
const paused = 'Listening stopped. Start again when you’re ready.';

// Only a click on the microphone control calls start(). Audio flows from
// MediaStreamSource to an analyser with no destination, recorder or upload.
export function noteInput({ state, reading, visible }) {
  let session;
  function stop(message) {
    const active = session;
    if (!active) return;
    session = null;
    clearTimeout(active.tick);
    clearTimeout(active.expiry);
    release(active.stream);
    if (active.ctx) {
      active.ctx.onstatechange = null;
      active.ctx.close().catch(() => {});
    }
    state('off', message);
  }
  async function start() {
    if (session || !visible()) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) {
      state('off', 'Microphone unavailable here. You can still hear each note.');
      return;
    }
    const current = session = { smooth: pitchTracker() };
    state('waiting', 'Waiting for microphone permission…');
    const end = message => { if (session === current) stop(message); };
    // A permission request may remain unanswered indefinitely.
    current.expiry = setTimeout(() => end('Microphone request timed out. Try again when ready.'), 45000);
    try {
      const ctx = current.ctx = new AudioContext();
      const request = navigator.mediaDevices.getUserMedia({ audio: {
        echoCancellation:false, noiseSuppression:false, autoGainControl:false, channelCount:1,
      }}).then(stream => {
        if (session !== current) release(stream);
        else current.stream = stream;
      });
      await Promise.all([request, ctx.resume()]);
      if (session !== current) return;
      if (!visible() || ctx.state !== 'running') return end(paused);
      const track = current.stream.getAudioTracks()[0];
      if (!track || track.readyState !== 'live') return end('No live microphone found. You can still play by ear.');
      track.onended = track.onmute = () => end(paused);
      ctx.onstatechange = () => { if (ctx.state !== 'running') end(paused); };
      const detector = makeDetector(ctx.sampleRate);
      const {size, detect} = detector;
      const input = ctx.createMediaStreamSource(current.stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = size;
      input.connect(analyser);
      const samples = new Float32Array(size);
      state('on', 'Listening. Play one note and let it ring.');
      clearTimeout(current.expiry);
      current.expiry = setTimeout(() => end('Microphone off after 3 minutes. Start again to keep going.'), LIMIT);
      function tick() {
        if (session !== current) return;
        if (!visible() || ctx.state !== 'running') return end(paused);
        analyser.getFloatTimeDomainData(samples);
        const estimate = detect(samples);
        // A noisy or unsteady sound is not a gap between repeated notes.
        reading(current.smooth(estimate), detector.signal);
        if (session === current) current.tick = setTimeout(tick, 80);
      }
      tick();
    } catch (error) {
      end(error.name === 'NotAllowedError' ? 'Microphone permission was not granted. You can still play by ear.'
        : 'Could not start the microphone. Check your input or try playing by ear.');
    }
  }
  return { start, stop, reset() { if (session) session.smooth = pitchTracker(); } };
}
