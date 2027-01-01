# Roadmap

ToneDef 1.16 adds a playable first lesson, larger type and frets, fretting-hand diagrams, portable self-checks, saved questions and editable staff notation. The [source guide](../LEARNING.md) covers the algorithms. The [release record](DEPLOYMENT.md) separates software checks from human evaluation.

## Next work in order of expected value

1. **Observe people using real instruments.** Run the [short playtest](PLAYTEST.md) with guitarists and bassists at different experience levels. Check the first sound, finger placement, listening, reading comfort and returning to a passage. Keep the reach estimates conservative until players can compare them.
2. **Check phones and assistive use.** Exercise real iOS and Android audio interruption, multi-touch and screen readers. Compare spoken focus and hidden exercises with keyboard-only use and larger text. Resolve measured barriers first.
3. **Explain difficult passages.** Show which locked step, fret window or string pool blocks a change when provable. Evaluate an optional actual scale length and alternatives for a single difficult chord. Avoid adding setup to the first lesson.
4. **Improve score reading.** Validate accidentals, dense chord collisions, compound meter and triplets with teachers. Prioritize a printable staff with synchronized tab before considering independent voices or interchange formats.
5. **Keep the editor responsive.** Profile 12 strings, 128 steps and large saved histories on modest devices. Use the existing identity and timing checks to target slow edits, then consider paging long archives.

## More instruments

Extract an InstrumentAdapter contract: stable physical positions, sounding pitch mapping, playable candidate enumeration, layout, and technique vocabulary. Preserve absolute MIDI pitch plus notation spelling in the theory engine while keeping the adapter's physical coordinates canonical in each project. A piano adapter has keys; a wind adapter needs instrument transposition and fingering/range data; violin needs continuous pitch/stopped-position decisions. Version migrations and adapter-specific goldens must precede import support. Do not label the existing 1–12 string configuration as a validated adapter for every instrument.

## Evidence limits

A self-check records the player’s own ratings and time from start to last rating, including pauses. It cannot establish performance accuracy. A movement score estimates cost, and offline audio tests measure signals. Neither provides a human judgment.
