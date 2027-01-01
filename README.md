# ToneDef

Explore guitar and bass on an interactive fretboard. Hear a note, see where to put your fingers, then read or change the rhythm. Save a tricky passage at your own speed and return to it later.

[Open ToneDef](https://generalgroovy.github.io/tonedef/) · [Learn the code and rebuild it](LEARNING.md) · [Release verification](docs/DEPLOYMENT.md)

**Start with one note.** On the Notes lesson choose **Find C on the neck**. ToneDef plays it and takes you to the highlighted string and fret. Tap it yourself or use the arrow keys and hold Enter. For bigger notes and instructions, use **More → Larger text & frets** in Learn or Practice.

**Play it on your instrument.** Choose **Try on your instrument** after finding a note, or **More → Check a note**. Play one string at a time. **Hear note** works by ear. **Use microphone** is optional. The meter and words show whether the pitch is low, high or a match. Try **Open strings** to check tuning.

**Try a short round.** In Learn, open **Challenge yourself**, choose **Find notes** and pick one string. Start the challenge. **Show me** points out one answer. Tap it, then choose **Next**. At the end, **Review missed** tries those questions again. Choose **Save missed** to keep them for later.

**Build up one note at a time.** Open **Practice → Build up → Make pattern**. Play the two notes. When you can play them comfortably, try **Next pattern** to reverse them. Choose **Level 2 →** when you want a third note. Your speed stays the same.

**Play a short passage.** In Practice select a difficult step. Open **Passage & fingering → Just selected step → Show fingers & easier positions**. Read the diagram, try it and compare any alternative. Under **Check your progress & history**, start a self-check, rate the pass **Needs work**, then **Finish & save**. Open **Practice history** after a reload and choose **Review**.

ToneDef is the main guitar project. Useful melody contours from Guitar Practice Generator and practice cards from GeneralGroovy are included here; those older apps remain references.

## Architecture and design

A guitarist can play the same pitch on different strings. ToneDef therefore keeps the **string and fret** with each note. [The project model](src/model.js) uses `midiOf()` to derive pitch from that position and the open-string tuning. This preserves a fingering for the fretboard and tab while giving analysis and playback a pitch to work with.

**Follow a generated phrase**

1. The [generation controller](src/generation.js) snapshots the project and sends a copy to a [Web Worker](src/generation-worker.js). The worker runs generation, randomisation or practice generation away from the interface.
2. [The generator](src/generator.js) uses a seed, musical constraints and playable positions to build events. A locked event fixes its notes in place and constrains the search. If the requested contour cannot fit those locks and ranges, the generator can explain the conflict.
3. Before committing the result to history, the app compares the live project with its starting snapshot. If the player edited a note during generation, the late result is discarded. This is the cost of letting editing continue during a search.
4. [The audio layer](src/audio.js) turns the events into a `playbackPlan()` and schedules voices against the Web Audio clock. [Expression controls](src/expression.js) support edits such as slides and bends.

[The project model](src/model.js) also validates imports and keeps undo and redo history. Browser storage recovery is covered under [Saved work and recovery](#saved-work-and-recovery).

[Music tests](tests/music.test.mjs) · [Expression tests](tests/expression.test.mjs)

[Project overview](https://generalgroovy.web.app/apps/tonedef/) · [Architecture and rebuild guide](docs/REBUILD.md)

## Start here

**Try the finger guide with a ready example.** [Guitar F in two shapes](docs/examples/guitar-F.json) · [Bass C on two strings](docs/examples/bass-C.json). Download the raw file. Save your current project first, then use **More → Projects → Import JSON**. Compare steps 1 and 3 in Practice. [Step-by-step guide](docs/PLAYTEST.md#try-a-real-instrument).

**Find your way.** Learn explores theory, Practice builds exercises and Studio opens the complete editor. **Instrument** beside the neck opens tuning, sound and display. **Back** returns to the previous lesson or choices. On a small screen the bottom bar jumps between choices, fretboard and pattern. [Navigation and setup](docs/NAVIGATION.md).

**Read the neck.** Small neutral discs are outside the key. Colored rings are in the key. Filled squares show positions used in your pattern. The white outline follows the current step. A dashed square marks an outside-key pattern note. Every position remains playable.

**Learn** opens first with a six-part path: Notes → Steps → Scales → Intervals → Chords → Modes. Jump into any lesson. Tap a note for an explanation of its place in the scale; in Steps or Intervals, tap two notes for the named distance, direction and exact half-step count, including octaves. **Hear pair** replays them; **New pair** chooses a new start. Chords builds a root–third–fifth triad on any degree of a seven-note scale. Hear its tones without editing your pattern. Modes keep home fixed and name the changes from major. Definitions stay under Info.

**Practice** starts with a ready pattern. Press **Play** to hear it. Use **Practice goal** to choose an exercise, then **New pattern** to make it. Under **Shape next pattern** check **Random** only beside choices you want to vary. **Keep step** protects a selected note, chord or rest. Undo restores the previous pattern and settings.

### Choose how hard the next pattern feels

**Build up** starts with two notes and two ways to play them. The preview says **First** until you make the pattern. Changing the choices alone leaves the music in place. Press **Play pattern** to hear the current music. Use **Next pattern**, the back arrow or **Start over** to explore the orders in this level. You can move up or down at any time.

Each of the nine levels adds one available note. Every other level adds one step to play. **Level** chooses a pair of numbers. **Change the challenge** lets you set the two numbers separately, choose a lowest note and jump to a pattern by number. Try four nearby notes and three steps.

| Note order | What changes | Possible patterns with all jumps allowed |
| --- | --- | ---: |
| Low to high | Play each group once, going up | 4 |
| Any order | Rearrange those groups without repeating a note | 24 |
| Allow returns | A note can come back after a different one | 36 |

The count on screen includes only orders that fit your instrument, the largest jump and any **kept** steps. The same pitch on two strings counts once. If a level does not fit, try fewer notes, start lower or check **Strings, rhythm & reach**. For a kept chord or rest, release it first or choose **Back to regular patterns**. Your regular pattern controls and seed are still there. Use **Undo** to restore an earlier pattern.

### Practise, read and review

**Practise a passage** by opening **Passage & fingering**. Drag its endpoints or enter first and last step numbers. The middle grip moves the whole group. **Whole pattern** restores the full scope. **Play along** follows the guide. **Listen → play** alternates the guide with your own turn over a click. **Repeat** continues that cycle. An optional one-bar count-in runs once per start. Escape stops playback.

Under **Passage & fingering**, **Check one note at a time** starts at the selected step when it is in range. Use the arrows or turn on **Move on when I match**. Rest between repeated notes. Chords become one target per string. A steady pitch within about 15 cents counts as a match. This checks pitch only. The same note on a different string sounds at the same frequency. If the sound is very quiet or unclear, the guide suggests what to try. It also calls out a one-fret or one-octave difference.

**Show fingers & easier positions** numbers the fretting fingers from 1 (index) to 4 (little finger). A barre uses one finger across several strings. The diagram mirrors a left-handed neck. Use **Reach & barres** for a shorter reach or separate fingers. These suggestions estimate what fits. Choose a comfortable shape and skip one that feels awkward. Move to the next step for a cue about which fingers can stay in place. Expand the cue to see what moves when several fingers change.

To personalize the guide, enter your **Scale length** in millimetres. Choose a shape you already play easily and use its fret spacing as your limit, or enter a reach directly. **Remember for guitar** and **Remember for bass** store separate settings in this browser. You can reset either one.

Compare **Current** with **Suggested** for a passage or **Try another position** for one step. For several alternatives, try **Smallest fret gap first** to compare reaches. Read why a step stays where it is. An alternative may suit your fingers even when it takes more movement. Changing strings can change a string-crossing drill. The preview keeps pitch, spelling, strum order, locks and timing. Apply when ready. Undo restores the original.

**Sheet music & rhythm** opens by the pattern in Practice and Studio. Choose a step on the staff to change its length, split it into two or three equal parts, or add a rest of the same length after it. Use Left and Right, then Enter, to select by keyboard. A split keeps the total duration. Adding a rest extends it. Adding one step reverses later alternate strokes. Kept steps stay protected.

**Tab** lines up your string and fret numbers with the staff. Read string 1 at the top. Use the fret numbers on the neck, even with a capo. Parentheses mean keep holding. **Print / PDF** offers the whole pattern, passage or one step, with or without tab. Choose Save as PDF in the browser print window when available.

**Words** gives one instruction per step, including open strings, frets, pitches, rests and how many clicks to hold. A tied note stays one step. Use Up and Down to move through the list. For a paper copy or selectable text in a PDF, choose **Print / PDF → Layout → Steps in words**.

**Understand each move:** select a card or use the arrows below the neck. The step guide shows its pitches, position, duration, picking and spelled interval from the previous note. For chords it describes lowest-note movement and directs deeper analysis to Studio. **Hear** previews the selected step with its original picking direction.

**Check your progress & history** lets you mark **Clean pass** or **Needs work** on your own instrument. Three consecutive clean passes offer an optional 5 bpm increase. In Build up you can also try the next level. Both choices wait for you. Changing tempo resets the streak. After a passage or music change you can save the last rated version until you reload or discard it. **Finish & save** adds a note and a local snapshot. **Practice history** suggests passages whose last rating at that exact speed was **Needs work**. A clean pass at a slower tempo leaves the faster target available. Self-checks use only your ratings. Elapsed time includes breaks.

**Order, rhythm & picking** includes eight rhythms with counting cues for uneven patterns. Try swing eighths, gallop, reverse gallop or 3 + 3 + 2. They apply when you generate. A previously saved pattern keeps its notes and timing. Opting into rhythm randomization now samples a larger list, so an older seed can produce a different choice.

**Shape next pattern** groups order/rhythm/picking, per-string fret ranges, and pitch/reach/rests in separate disclosures. Active rules stay summarized; controls appear only for the pattern type and rhythm that use them. A group of two plays two sounding notes per chosen string, from low to high on a standard guitar, then cycles; the last group may be shorter. **Any** allows free string changes. Optional rests count toward pattern length but do not consume string-group slots. Grouping supports 1–16 notes per string. Chords play strings together; a saved incompatible grouping rule gets an explicit correction, with Undo.

**Drag to shape practice:** slide length or speed, drag a range endpoint to resize it, or move its middle grip to shift both ends together. Exact numbers and keyboard arrows remain available. Escape cancels a drag; one Undo reverses it. Random bounds and per-string fret ranges share these controls.

**Challenge yourself** offers four exercises. Find notes, find intervals from home, or **Match by ear** on one string or all enabled strings. These three exercises accept any octave on the chosen strings. Ear matching starts with hints hidden. **Recall melody** follows the exact pitches of your single-note pattern, or just the chosen passage in Practice. Rests are skipped and repeated notes remain separate steps.

An incorrect note, playing on the wrong string or choosing **Show me** adds that question to the review list. **Hear target** can be replayed freely. A review has its own first-try count. Open **Saved questions** to revisit a set. It keeps the original key, string choice and melody steps. After a review, choose whether to remove answers you got right on the first try. A round leaves the project and Undo history untouched. Challenges check only the answers you play on the screen.

String **1** is the top string on the displayed neck (high E on a standard guitar); **6** is low E. The low-to-high practice row therefore reads **6 → 1**. This display correction leaves physical IDs, tuning, saved notes and fret ranges unchanged.

**Play or scroll.** In Learn and Practice, hold up to four notes on different strings on a touch screen. Slide along a string or move up and down to bend. Prefer to scroll over the frets? Turn on **More → Swipe to scroll**. Tap notes to play them. The browser remembers this choice.

The simple fretboard always auditions without changing music, even if Studio's Hear clicks preference is off. Master volume still applies; **Turn sound on** appears when it is zero. Scale previews stop on Escape, navigation, changing the key, or starting another sound. **Studio** provides the full editor and analysis; **Arrange** restores your saved movable panels. **Instrument** beside the neck or **More → Instrument setup** opens configuration. **More → Projects** saves, imports and exports projects; **Backup** downloads editable JSON.

At laptop sizes, the main choices, neck and pattern share the screen. Small screens stack them, with the neck and longer patterns scrolling horizontally. Large targets, keyboard support and short instructions make a gentle starting point; suitability for a particular young learner still needs observation with that learner.

## Go deeper in Studio

1. Choose one of eight recipes in **Exercise**, from First notes & pulse to Seventh-chord changes. This configures the rules without replacing your music.
2. Shape the type, length, melodic sequence/direction, rhythm, tempo and picking. **Pitch & reach** holds deeper limits; **Practice range** sets inclusive bounds for each physical string by drag, tap, keyboard or numeric entry.
3. Press **Generate** to use the saved seed. **Variation** advances the seed while retaining your rules. Lock timeline events that must survive regeneration. Advanced **Randomize flagged** can also alter explicitly enabled settings.
4. Select a card in **Pattern** and edit its notes on the fretboard. **Chord** keeps one note per string; **Melody** edits one note per event. Enable **Append** to record a sequence.
5. Press **Play**. Tempo, loop and metronome are in Exercise; sound and meter are in Instrument. **Stop** releases playback and restores the editing selection.
6. Use **Projects** to save a named copy, export JSON, export tab or download a Markdown practice card.

**Studio** keeps all eight core areas visible together on a laptop. Larger contents scroll within their area; ↗ expands it and Escape returns. Small screens stack the areas with independent neck panning. **Arrange** retains saved panel arrangements and resize controls.
Projects opens with the name field focused. Save confirmations and import errors stay inside the dialog; **Import JSON** also works from the keyboard. A rejected import leaves the current project unchanged.

Per-string bounds intersect the visible fret window, capo, key, pitch and open-string settings. Even effective open strings must fit their range. Bounds attach to physical string IDs and remain saved when tuning or string count changes; off-instrument frets are unavailable. They constrain new generation, including randomized variants, without moving existing or locked notes.

When retuning affects a note, choose **Keep sounding pitches** to search the whole chord for a playable assignment on separate strings. ToneDef minimizes total fret movement, then string changes. **Keep physical positions** lets the pitch change with the tuning. Locked notes stay fixed. If a change cannot be made, the original project remains open.

An impossible generation request leaves your work unchanged. Widen the range, reduce the length, allow repeats or relax the leap limit. Free-melody Arch rises and falls; structured Arch retraces the motif at its midpoint. Thirds and groups follow collection positions, so an ascending motif can contain local downward steps. Rests do not advance the melodic sequence. Rhythm cycles include rest slots; locked events retain their exact durations.

## Controls

| Control | Behavior |
| --- | --- |
| Edit notes | Tap to audition and toggle; drag to preview without editing |
| Explore | Play without changing the pattern |
| Hold and drag | Horizontal slide on a physical string; vertical bend up to two semitones |
| Edit key / right-click / Shift+F10 | Change key membership without changing selected notes |
| Arrow keys; Enter or Space | Move fret focus; edit the focused note |
| Explore keyboard | Hold Space/Enter and use arrows for slide/bend; release or Escape stops |
| Undo / Redo | Restore project edits, including generation and settings |
| Learn / Practice / Studio | Short learning activities, configurable patterns, or full editing and analysis |
| Studio → Arrange | Your saved adjustable panel arrangement |

Large filled notes are selected, medium colored notes are in the key and small notes are outside it. Labels accompany interval colors. The From/To interval comparison uses the selected chord or up to four nearby sounding melody events, with event numbers shown. Swap reverses the direction; detailed frequency calculations stay under a disclosure. Key map and chord motion add context; chord motion compares sorted pitches, not inferred independent voices.

## Saved work and recovery

The current project autosaves in this browser. Panel layout saves separately. When a save fails, **Changes unsaved** stays visible with **Export JSON** and **Retry save**. If another tab saved a different project, export the work you want to keep before reloading. The previous good save is a best-effort recovery copy. If neither save can be read, the example opens without replacing the damaged storage until you edit.

**Projects** holds up to 20 named copies. Export any copy directly. When full, explicitly delete a copy to free a slot. Deleting a saved copy requires confirmation and leaves the open project intact. If the library is damaged, it stays read-only. Download the original library data for recovery and export intact entries individually. That raw library download is not a single importable project. Closing Projects or choosing a newer file cancels a pending import.

**Practice history** and **Saved questions** each hold up to 100 explicitly saved entries in this browser. When there are more than five entries, search the list or browse five at a time. Export and Clear all cover the whole library, even when a search is active. Each library has its own restore controls. Choose the matching JSON file, review how many entries are new, then choose **Add new entries**. Existing entries stay intact. Damaged files or too many additions stop the whole restore. The history file includes your notes and projects, so keep it private. Files exported by 1.15 still work. Limits are 64 MB for history and 2 MB for questions.

For one editable pattern, choose **Project JSON** on a session. Clearing site data removes all local history and saved sets.

**Projects → Export MIDI** downloads a format-0 file containing one pass of the entire pattern, including rests, tempo, meter and strum timing. Separate string channels keep unisons distinct. Playback in other software depends on its instrument sounds. Count-ins, guide responses, repeat cycles, practice notes and editing settings stay out of the file.

**Export JSON before clearing browser data or moving between sites/devices.** The public GitHub app and localhost have separate browser storage. Exported JSON is the editable backup. Text tab and Markdown practice cards are reference exports and cannot be imported as projects. Older ToneDef saves receive missing contour/range, sequence/rhythm and Practice defaults automatically; all new Practice randomization options start off. GeneralGroovy browser storage is not migrated.

**Microphone privacy.** Only **Use microphone** asks for input, on HTTPS or localhost. The browser analyzes one note at a time on this device. ToneDef sends no audio, saves no recordings and keeps no pitch history. **Hear note**, closing the dialog, leaving the page or reaching three minutes stops listening. You can deny permission and still play by ear.

No account, server database, analytics or external fonts are required.

## Run locally

Requires Node.js 22 or newer. From this checkout:

```sh
npm start
```

Open `http://127.0.0.1:4173/tonedef/`. Use `npm.cmd` on Windows if PowerShell blocks `npm.ps1`. ES modules and the generation worker require HTTP; opening `index.html` directly is unsupported.

To build and preview the deployable app:

```sh
npm run build
npm run preview
```

Only `dist/` is published. There are no application or build dependencies.

## Check changes

```sh
npm ci
npm run check
npm test
npm run build
```

Run `npm run test:browser` after building. It uses isolated Playwright 1.57.0 with Chromium. The [setup and debugging guide](LEARNING.md#build-test-and-debug) covers axe, Firefox and WebKit checks. Pages waits for application, layout and cross-browser checks. Run `npm run verify:live` from the clean deployed commit to compare the manifest and every listed file over HTTPS. A [separate Windows job](.github/workflows/screen-reader.yml) checks speech using NVDA.

The tests cover musical invariants, storage compatibility, locks, input recovery and the actual generation workflow. See [release results](docs/DEPLOYMENT.md) and [the hands-on test plan](docs/PLAYTEST.md) for what still needs human evaluation.

## Scope and reference

ToneDef supports 1–12 strings, octave-aware and re-entrant tunings, capo, 36 frets, 128 edited events and 64 generated events. Edited chords allow 12 notes, generated voicings six. Each project JSON import is limited to 500 KB. Pitches use 12-tone equal temperament with A4 at 440 Hz. Fret numbers are absolute. The finger guide estimates reach. The staff shows one rhythm at a time, including chord tones. Printing makes a reading copy. Editable score interchange, chord recognition from a microphone, automatic rhythm grading and cloud sync remain outside the current scope. Background noise, overlapping notes and overtones can affect pitch readings.

- [Current practice workflow and engineering examples](LEARNING.md) and [earlier workspace contract](docs/EXERCISE-WORKSPACE.md)
- [Consolidation and contour behavior](docs/CONSOLIDATION.md)
- [Expressive fretboard](docs/EXPRESSIVE-FRETBOARD.md) and [sound/playback](docs/GUITAR-PLAYBACK.md)
- [Rebuild contract](docs/REBUILD.md) and [workspace behavior](docs/GUI-WORKSPACE.md)
- [Historical acceptance evidence](docs/ACCEPTANCE.md) and [roadmap](docs/ROADMAP.md)

MIT license.
