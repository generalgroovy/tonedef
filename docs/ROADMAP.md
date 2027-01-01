# Roadmap

ToneDef 1.18 adds a two-note starting point and nine levels with exact pattern counts. Players can also read a passage in words, check a single pitch and follow changes between grips. See [how it works](../LEARNING.md), [what was verified](DEPLOYMENT.md) and [the hands-on test plan](PLAYTEST.md).

## Next work in order of expected value

1. **Observe learners on real instruments.** Try [Build up](PLAYTEST.md#build-up-at-the-players-pace) with new and experienced players across ages. Look for an unprompted first sound, correct string and voluntary change in difficulty. Compare the pitch guide with a tuner on guitar and bass across microphones, attacks and room noise.
2. **Check physical phones and assistive use.** Exercise iOS Safari and Android Chrome with VoiceOver and TalkBack. Test interruptions, permission indicators, enlarged text, hidden hints, focus after changing levels, scrolling and multitouch in both orientations.
3. **Review teaching cues with players and teachers.** Compare actual anchor fingers, barres and comfortable alternatives across scale lengths. Read tied passages in words, on staff and tab, and on paper. Check printer margins, awkward page turns, independent PDF reading and the new accidental reminders.
4. **Profile the remaining large operations.** Keep and Undo can reuse the board. Measure full score edits and opening, review ranking and archive restore on modest hardware. Recheck slow outliers in decoding and simple hand shapes before introducing separate summaries or more caches.

## More instruments

Extract an InstrumentAdapter contract: stable physical positions, sounding pitch mapping, playable candidate enumeration, layout, and technique vocabulary. Preserve absolute MIDI pitch plus notation spelling in the theory engine while keeping the adapter's physical coordinates canonical in each project. A piano adapter has keys; a wind adapter needs instrument transposition and fingering/range data; violin needs continuous pitch/stopped-position decisions. Version migrations and adapter-specific goldens must precede import support. Do not label the existing 1–12 string configuration as a validated adapter for every instrument.

## Evidence limits

A self-check records the player’s own ratings and time from start to last rating, including pauses. It cannot establish performance accuracy. A movement score estimates cost, and offline audio tests measure signals. Neither provides a human judgment.
