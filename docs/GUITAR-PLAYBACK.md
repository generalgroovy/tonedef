# Guitar and bass playback

Choose **Instrument → Sound → Plucked · guitar / bass**. Existing projects keep their waveform choice. The saved `guitar` value selects the plucked family. Sine and triangle remain available. No samples or network requests are needed.

## From physical notes to time

[The player](../src/audio.js) sorts each chord by physical string ID, even in a re-entrant tuning. Free and Down move up through the IDs. Up reverses that order. Alternate uses the original event index even in a short passage. Fingers triggers the strings together. Other chords use a 25 ms spacing capped by event duration divided by the number of notes plus one.

Each string rings for 82% of its remaining slot after the strum offset. This prevents a fast final string extending into a rest. Metronome clicks are capped at the end of each turn. The same plan drives **Hear**, playback and the current fretboard highlight. A preview never changes editing selection.

## From pitch to samples

[The timbre module](../src/timbre.js) treats the tuning as bass when the lowest open MIDI pitch is at most 30 and the highest at most 52. This covers the included bass presets and keeps extended guitars in the guitar register. A custom tuning on either side of that boundary may sound different from the player's intended instrument. The choice stays fixed through a capo change, high note or slide.

Each audio context reuses up to four [normalized periodic waves](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/createPeriodicWave). The 32 sine coefficients are `sin(π × harmonic × position) / harmonic^power`. A pluck further from the bridge and a steeper rolloff soften the fingerstyle attack. These are design choices informed by [plucked-string acoustics](https://acoustics.org/pressroom/httpdocs/160th/carral.html).

| Picked voice | Position | Attack | Low-pass cutoff in multiples of the fundamental | Decay to that cutoff |
| --- | --- | --- | --- | --- |
| Guitar | 0.125 | 2 ms | 28 → 3.1 | 240 ms |
| Bass | 0.205 | 5 ms | 15 → 2.2 | 170 ms |

Fingerstyle adds 0.055 to position, raises the exponent from 1.5 to 1.7 and multiplies attack time by 1.5. Short durations compress the envelope. Each voice owns one oscillator, one low-pass filter and one gain node. Pitch gestures move both oscillator and filter. The gain reaches zero before cleanup. Stop cancels queued attacks and fades active voices over 8 ms.

## MIDI interchange

[The format-0 writer](../src/midi.js) uses 1,920 ticks per quarter note. Each of ToneDef’s 96 project ticks becomes 20 MIDI ticks, giving a short strum room for distinct attacks. Written boundaries stay integral and offsets round once. Each string gets a channel, skipping General MIDI channel 10. Simultaneous unisons remain independent. Note-offs occur at the written event end. The receiving instrument supplies its own envelope.

The file includes tempo, meter, click grouping, program selections and a single pass including trailing rests. Waveform, count-in, response turns, loops, title and practice notes stay local. Keep project JSON to retain string positions, spelling and generation settings. See [Standard MIDI Files](https://midi.org/standard-midi-files).

## Verify changes

[Clock tests](../tests/audio-clock.test.mjs) exercise scheduling. [Voice tests](../tests/timbre.test.mjs) cover waveform caching, envelope order and short events. [MIDI tests](../tests/midi.test.mjs) parse bytes independently of the writer. [Browser signal checks](../scripts/sound-checks.mjs) use [offline rendering](https://developer.mozilla.org/en-US/docs/Web/API/OfflineAudioContext/startRendering) to measure pitch, relative harmonics, dynamics, silence and cancellation without speakers. Naturalness, physical audio latency and comfort still require listening and player trials.
