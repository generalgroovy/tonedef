# Roadmap

ToneDef 1.15 adds saved self-checks, review by tempo, fingering previews, eight rhythm choices, tuning-aware plucks and MIDI export. The [source guide](../LEARNING.md) covers the algorithms and the [release record](DEPLOYMENT.md) distinguishes automated evidence from human acceptance.

## Next work in order of expected value

1. **Play through real passages with musicians.** Compare original and suggested positions with different hand spans, capo settings and tunings. Observe whether a player can save a troublesome measure, return the next day, find the right speed and reproduce it. Collect concrete failures before tuning movement weights or adding finger assignments.
2. **Check physical input, assistive technology and listening.** Test Safari on iPhone, Chrome on Android, screen readers and keyboards. Exercise slides, bends, small-screen dialogs, audio interruption and private browsing. Compare picked guitar and fingerstyle bass at matched volume on headphones and speakers.
3. **Make review portable.** The current local archive is export-only. Design a versioned restore with preview, duplicate detection, validation and an atomic capacity check. Evaluate a separate opt-in queue for missed fretboard questions. Keep those answers distinct from self-rated instrumental passes.
4. **Explain difficult voicings.** When no lower-cost path exists, show the limiting locked step, string pool or fret window if the solver can prove the reason. Test reach, barres and independent voice motion on real music before implying physical feasibility.
5. **Keep reducing integration complexity.** Move generation request ownership and incremental board updates out of the app module under tests for stale requests, focus and playback. Evaluate readable staff notation and per-string MIDI articulation after the playback and comfort trials.

## More instruments

Extract an InstrumentAdapter contract: stable physical positions, sounding pitch mapping, playable candidate enumeration, layout, and technique vocabulary. Preserve absolute MIDI pitch plus notation spelling in the theory engine while keeping the adapter's physical coordinates canonical in each project. A piano adapter has keys; a wind adapter needs instrument transposition and fingering/range data; violin needs continuous pitch/stopped-position decisions. Version migrations and adapter-specific goldens must precede import support. Do not label the existing 1–12 string configuration as a validated adapter for every instrument.

## Evidence limits

A self-check records the player’s own ratings and time from start to last rating, including pauses. It cannot establish performance accuracy. A movement score estimates cost, and offline audio tests measure signals. Neither provides a human judgment.
