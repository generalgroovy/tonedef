# Roadmap

ToneDef 1.17 lets players check one note, adjust the finger guide, read or print a staff with tab and find saved passages. See [how it works](../LEARNING.md), [what was verified](DEPLOYMENT.md) and [the hands-on test plan](PLAYTEST.md).

## Next work in order of expected value

1. **Observe first use on guitar and bass.** Try the [two short exercises](PLAYTEST.md) with new and experienced players across ages. Look for an unprompted first sound, correct string, comfortable reach and a successful return to a saved task. Compare input with an independent tuner across microphone types, low notes and room noise before adjusting thresholds.
2. **Check physical phones and assistive use.** Exercise iOS Safari and Android Chrome, VoiceOver and TalkBack, operating system interruptions and permission indicators. Check multitouch cancellation, scroll, enlarged text, keyboard focus and the hidden challenge in both orientations.
3. **Improve hand guidance from observed problems.** Compare suggested and preferred positions on short and long scales, with and without barres. Check whether a blocked example explains the next action. Evaluate string width or technique only when the current measurements fall short.
4. **Read the printouts with teachers.** Test dense chords and repeated accidentals, tied notes across lines, compound rhythms, triplets, page turns and printer margins. Check screen reader access to exported PDFs separately. Consider independent voices or editable score interchange after the teaching cases are clear.
5. **Profile the remaining large operations.** Selection and paging now avoid many unnecessary elements. Measure full edits, Undo, score opening, review ranking and archive restore on modest hardware. Consider separate history summaries if reading full snapshots still causes stalls.

## More instruments

Extract an InstrumentAdapter contract: stable physical positions, sounding pitch mapping, playable candidate enumeration, layout, and technique vocabulary. Preserve absolute MIDI pitch plus notation spelling in the theory engine while keeping the adapter's physical coordinates canonical in each project. A piano adapter has keys; a wind adapter needs instrument transposition and fingering/range data; violin needs continuous pitch/stopped-position decisions. Version migrations and adapter-specific goldens must precede import support. Do not label the existing 1–12 string configuration as a validated adapter for every instrument.

## Evidence limits

A self-check records the player’s own ratings and time from start to last rating, including pauses. It cannot establish performance accuracy. A movement score estimates cost, and offline audio tests measure signals. Neither provides a human judgment.
