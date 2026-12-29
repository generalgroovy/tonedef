# How ToneDef works

ToneDef connects three views of the same music. A guitarist or bassist can **find** a pitch in Learn, **repeat** a passage in Practice and **edit** a fingering in Studio. Start with one question. If two strings can play the same pitch, what information would be lost by saving only the pitch?

## Start with the coordinates

A saved note has an ID, a physical string ID, a fret and an optional written spelling. Its pitch comes from the current tuning. A capo changes the first playable fret. It never gets added a second time.

```js
// Standard guitar, saved A string, displayed as string 5
const midi = 45 + 3                // C3, MIDI 48
const pitchClass = midi % 12       // C, independent of octave
const inKey = Boolean(mask & (1 << pitchClass))
const hertz = 440 * 2 ** ((midi - 69) / 12)
```

The same C3 is available on the low E string at fret 8. Both positions sound alike in the pitch model, yet tab and finger movement differ. Storage starts with `s0` at the bottom of the neck. Display number = string count − physical index. Left-handed display reverses fret order. Neither change renumbers saved positions. A re-entrant tuning can place a lower pitch on a higher row.

A time slot is an **event**. A rest has zero notes, a melody event has at most one, a chord has at most one per string. Each carries its own duration, picking and lock. A quarter note is 96 ticks, so an eighth-note triplet takes 32 ticks. At 120 quarter notes per minute a 96-tick event lasts 0.5 seconds.

Spelling adds information that MIDI alone cannot supply. Interval quality depends on letter distance as well as semitones. Chord analysis can derive up to four accidentals internally, while a saved spelling override accepts at most two. Roman numerals give root degree and chord quality, with extensions such as `Imaj9`. ToneDef writes `Iadd6` for a major triad with an added sixth to avoid confusion with inversion notation.

## Source map and reading order

| Read | Responsibility | Inspect first |
| --- | --- | --- |
| 1 | Pitch, spelling, chord recognition and intervals | [theory.js](src/theory.js), [interval-view.js](src/interval-view.js), [analysis-context.js](src/analysis-context.js) |
| 2 | Project schema, presets, validation, retuning, history and tab | [model.js](src/model.js), [project-storage.js](src/project-storage.js) |
| 3 | Exercises, seeded search and background generation | [exercises.js](src/exercises.js), [generator.js](src/generator.js), [practice-options.js](src/practice-options.js), [generation-worker.js](src/generation-worker.js) |
| 4 | Convert events to time, synthesize notes, interpret physical gestures | [audio.js](src/audio.js), [expression.js](src/expression.js) |
| 5 | Lessons, exercises and answer scoring | [learning.js](src/learning.js), [recall-round.js](src/recall-round.js), [recall.js](src/recall.js) |
| 6 | Practice controls, playback scope, self-assessment and Markdown export | [practice-view.js](src/practice-view.js), [focused-practice.js](src/focused-practice.js), [practice-coach.js](src/practice-coach.js), [practice.js](src/practice.js) |
| 7 | Ranges, positions, panel geometry and help | [practice-ranges.js](src/practice-ranges.js), [range-controls.js](src/range-controls.js), [note-state.js](src/note-state.js), [layout.js](src/layout.js), [help.js](src/help.js) |
| 8 | Browser entry, event delegation, view mounting and focus | [index.html](index.html), [app.js](src/app.js), [workspace.js](src/workspace.js) |

The browser loads native JavaScript modules. The CSS cascade runs from [base styles](styles.css) through [compact layout](compact.css) to [workspace rules](workspace.css). There is no framework, bundle transform or application server. Node supplies local HTTP, the build and the test runner. Playwright is installed separately for browser tests. The older [rebuild specification](docs/REBUILD.md) has full tables and historical design decisions.

## Lifecycle and ownership

```text
index.html → app.js → restore → History → render → mountWorkspace
                         ↑           ↑                 ↓
                  browser storage    └── commit ← validated edit
                                                    ↑
                  snapshot → worker → candidate ────┘
                  passage  → playbackPlan → audio clock → highlights
                  attack   → recall round → feedback and review
```

1. On startup the storage adapter tries the current v2 save, then a last-good copy if the current data is damaged. A first visit opens First steps. Import migrates older data before validation. Invalid input cannot enter history.
2. A project holds settings, randomization flags, practice rules, ordered events and the selected event ID. A committed edit validates and snapshots the previous project. Undo retains up to 80 edits. After a new edit the redo stack is empty.
3. `render()` captures focus, pan and disclosure state, rebuilds markup, mounts the selected workspace and restores the view. Delegated handlers survive element replacement. Frequent playback updates change the current board and guide without adding history entries.
4. Passage bounds, count-in, response mode, challenge answers and the self-check streak are session state. Workspace preferences persist separately. A named copy is a snapshot. Editing the open project leaves that copy unchanged.
5. Saving compares the last observed storage value with the current one. A detected competing write leaves the local edit in memory with export and retry available. This check is best effort. Web Storage offers no atomic cross-tab transaction. A successful current save may rotate the previous valid value into backup. A corrupt library stays read-only.

## Trace four workflows

### Generate a playable pattern

Choose a goal, then press **New pattern**. The goal sets constraints. `runGeneration` snapshots the project and starts a module worker. Practice chooses only settings flagged for variation and advances the seed. A free melody can use a fast walk. A constrained contour prunes unreachable pitches backward from the final step, then picks a path forward. A locked pitch fixes a layer. Rests consume time without advancing the melodic contour. Structured sequences use offsets in the collection, so a third can span three or four semitones.

The worker sends a candidate or a reason for failure. The app checks request identity and the starting snapshot before committing. A cancelled request or a late result after an edit cannot replace the user's newer project. The JSON snapshot preserves edits and locks that a seed alone cannot reproduce.

### Retune a chord

Suppose two strings move from MIDI 38 and 43 to 40 and 45. The original notes are B2 at fret 9 and G2 at fret 0. G2 can now use only the first string. Assigning B2 there first would strand G2. **Keep sounding pitches** gives B2 the second string at fret 2 and G2 the first at fret 3.

`refinger` considers all feasible strings for each pitch. A bit mask records used strings. Each bit added assigns one note, so the mask also identifies the next row. Memoization bounds the search at 4,096 states for 12 strings. The cost prioritizes total fret movement and then counts changed strings. Locked positions are protected. The cost cannot infer a player's hand size, fingering technique or comfort.

### Match by ear or review a passage

In Learn, choose one string and **Match by ear**. `recallTargets` collects scale pitch classes reachable on the enabled, visible neck, including the capo position. A correct pitch class on the wrong string counts as a miss. In Practice, **Recall melody** slices the chosen inclusive passage, drops silent events and keeps the original step numbers. An octave substitution fails here.

Each question can be solved once. A failed attempt or **Show me** marks it for review. Review starts a fresh round over the missed questions. Repeated melody notes remain separate. Only an attack counts, so slide and bend updates cannot submit a stream of guesses. Ending a round clears that in-memory state without saving.

### Listen and respond

`playbackPlan` converts ticks using `60 / tempo / 96`, preserving original event indices for alternate strokes. **Listen → play** appends a second turn with silent guide notes and a click. Each turn starts its own pulse, even for an off-beat passage. A 6/8 count-in has two dotted-quarter pulses. A 7/8 count-in has seven eighth-note pulses.

The JavaScript timer wakes about every 20 ms to queue up to 120 ms of audio against `AudioContext.currentTime`. Integer beat indices prevent extra clicks from accumulated rounding. After a stall, expired attacks are dropped. Stop invalidates pending audio initialization and releases voices. A shared periodic wave supplies the guitar timbre. Each voice has its own gain and filter. This is a synthesized guide.

## Build, test and debug

Use a full Git checkout and Node 22 or newer. CI uses Node 24. In PowerShell use `npm.cmd` if script policy blocks `npm.ps1`.

```sh
npm ci
npm start
# Visit http://127.0.0.1:4173/tonedef/ and stop with Ctrl+C.
npm run check
npm test
npm run build
npm run preview
```

Source and preview use the same local origin by default. Choose a fresh browser profile or set `TONEDEF_PORT` when testing recovery. Export JSON before experimenting with your own music. Opening the HTML directly will not load the module worker reliably.

For isolated browser tooling on Windows, stop the preview first if needed.

```powershell
$tools = Join-Path $env:TEMP 'tonedef-browser'
npm.cmd install --prefix $tools --no-audit --no-fund --package-lock=false playwright@1.57.0
& "$tools\node_modules\.bin\playwright.cmd" install chromium
$env:TONEDEF_PLAYWRIGHT_PATH = "$tools\node_modules\playwright\index.mjs"
npm.cmd run test:browser
```

- Start with `node --test tests/recall-round.test.mjs` to debug scoring. On a constrained computer use `node --test --test-concurrency=1 tests/*.test.mjs`.
- Set breakpoints in `commit`, the worker message handler and `Player.playPlan`. Inspect the event ID, absolute fret, MIDI value and scheduled start separately.
- [Browser checks](scripts/check-layout.mjs) serve the built app and a historical comparison using a local ephemeral port. Screenshots and measurements land in `test-results/compact-ui/`. A shallow clone may lack the comparison commit.
- Add new public modules to [the build allowlist](scripts/build.mjs). Unexpected files in `dist/` stop the build. Move them aside and rerun. [Pages](.github/workflows/pages.yml) publishes only main after both jobs pass. On the deployed commit rebuild and run `npm run verify:live` for the HTTPS byte comparison.

## Rebuild milestones and exercises

| Stage | Implement or modify | Independent acceptance check |
| --- | --- | --- |
| 1 | Write pitch conversion, 12-bit masks and spelled intervals | B♯3 and C4 both equal 60. C–F♯ and C–G♭ span six semitones with different interval names. |
| 2 | Draw the neck and implement chord editing | Standard string 5 fret 3 and string 6 fret 8 both play C3. Save and reload, edit one position and undo that edit without moving the other position. |
| 3 | Add the seeded melody search and a rhythm recipe | The same seed and constraints yield the same positions. A locked event keeps its duration. Impossible constraints leave the original intact. See [exercise tests](tests/exercises.test.mjs). |
| 4 | Add guide playback, then the response pass | Simulate the clock in [these tests](tests/audio-clock.test.mjs). All eight meters count exactly one bar at every integer tempo from 30 to 240. |
| 5 | Add string challenges, then review only missed steps | Match one pitch in the wrong register. Check that note recall accepts it and melody recall rejects it. A hint puts exactly that question in review. |
| 6 | Add persistence, error recovery and the responsive workspace | Reject a delayed import after closing Projects. Simulate a full store. Export the unsaved work, restore write access and retry. Compare the JSON using [storage checks](scripts/storage-checks.mjs). |

To add a scale, pair semitone offsets with diatonic degrees in `SCALE_DEFS`, preserve existing preset order and test all 12 tonics. To add a setting, update `SCHEMA`, default and migration behavior, its UI and validation tests. For new UI-only feedback prefer session state. For a new instrument with continuous pitch, replace the discrete position model before reusing its fret search.

## Further reading

[Web Audio scheduling](https://web.dev/articles/audio-scheduling) explains the two clocks. [MDN's Web Storage guide](https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API/Using_the_Web_Storage_API) covers quota and availability errors. [WCAG label in name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html) explains why the spoken control name includes visible text. [Retrieval practice research](https://pubmed.ncbi.nlm.nih.gov/18276894/) motivates retesting missed material. It studied vocabulary. Learning outcomes for ToneDef still require musician testing.
