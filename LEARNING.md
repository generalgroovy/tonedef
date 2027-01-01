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
| 2 | Project schema, presets, validation, retuning, history and file exchange | [model.js](src/model.js), [project-storage.js](src/project-storage.js), [projects.js](src/projects.js), [ui.js](src/ui.js) |
| 3 | Exercises, seeded search and background generation | [exercises.js](src/exercises.js), [generator.js](src/generator.js), [practice-options.js](src/practice-options.js), [generation.js](src/generation.js), [generation-worker.js](src/generation-worker.js) |
| 3a | Count and retrieve graded patterns | [combinations.js](src/combinations.js), [build-up.js](src/build-up.js), [build-up-view.js](src/build-up-view.js) |
| 4 | Plan attacks, synthesize or export them and handle gestures | [audio.js](src/audio.js), [timbre.js](src/timbre.js), [midi.js](src/midi.js), [expression.js](src/expression.js) |
| 4a | Check one physical note on request | [check-note.js](src/check-note.js), [note-input.js](src/note-input.js), [pitch.js](src/pitch.js) |
| 5 | Lessons, exercises and answer scoring | [learning.js](src/learning.js), [recall-round.js](src/recall-round.js), [recall.js](src/recall.js) |
| 6 | Practice controls, playback scope, self-assessment and Markdown export | [practice-view.js](src/practice-view.js), [focused-practice.js](src/focused-practice.js), [practice-coach.js](src/practice-coach.js), [practice.js](src/practice.js) |
| 6a | Choose positions, assign fingers and compare changes | [fingering.js](src/fingering.js), [hand.js](src/hand.js), [hand-profile.js](src/hand-profile.js), [fingering-view.js](src/fingering-view.js) |
| 6b | Snapshot and review self-checks | [practice-journal.js](src/practice-journal.js), [practice-history.js](src/practice-history.js) |
| 6c | Persist, preview and restore two independent archives | [journal-store.js](src/journal-store.js), [review-sets.js](src/review-sets.js), [archive-view.js](src/archive-view.js) |
| 6d | Derive, draw, edit and print the score | [score.js](src/score.js), [staff.js](src/staff.js), [notation.js](src/notation.js), [print-score.js](src/print-score.js) |
| 7 | Ranges, positions, panel geometry and help | [practice-ranges.js](src/practice-ranges.js), [range-controls.js](src/range-controls.js), [fretboard.js](src/fretboard.js), [note-state.js](src/note-state.js), [layout.js](src/layout.js), [help.js](src/help.js) |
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
                  ratings  → last rated snapshot → explicit save → IndexedDB
                  review   → validated project and passage → commit
```

1. On startup the storage adapter tries the current v2 save, then a last-good copy if the current data is damaged. A first visit opens First steps. Import migrates older data before validation. Invalid input cannot enter history.
2. A project holds settings, randomization flags, practice rules, ordered events and the selected event ID. A committed edit validates and snapshots the previous project. Undo retains up to 80 edits. After a new edit the redo stack is empty.
3. `render()` captures focus, pan and disclosure state, rebuilds markup, mounts the selected workspace and restores the view. Delegated handlers survive element replacement. The optional notation panel computes its SVG only when opened. The first Learn action finds the home pitch on the lowest visible fret, plays it and focuses that button. Reading size and swipe behavior are browser preferences outside the project.
4. Passage bounds, count-in, response mode, challenge answers and the active streak live in memory. A weak map associates passage bounds with Undo and Redo snapshots, so reviewing a saved passage is reversible. Workspace preferences persist separately. Named copies and finished self-checks each keep independent project snapshots.
5. Saving compares the last observed storage value with the current one. A detected competing write leaves the local edit in memory with export and retry available. This check is best effort. Web Storage offers no atomic cross-tab transaction. A successful current save may rotate the previous valid value into backup. A corrupt library stays read-only.

## Trace the workflows

### Follow a chord without replacing the neck

`fretboard.view()` creates cells keyed by string and fret. `mount()` associates those keys with the new buttons and installs the resize observer. On each change in sounding event, `refresh()` visits the union of old and new positions. A chord-root change can recolor every fret, so that case visits the whole map. The original HTML and later updates share one description of spelling, color and accessible name. The challenge owns masked labels until it ends.

Example for a move from s1:3 to s2:2 with fixed tonic. Only the two positions need a new selected state. The same buttons retain focus order, listeners and scroll position. String captions and the chord overlay update separately. The [browser regression](scripts/access-checks.mjs) compares the actual sounding step, staff highlight and selected buttons through a loop.

In Practice, `selectStep` can also update the board in place. It still calls `commit` for validation, Undo, passage tracking and persistence. A callback then updates the card, lock, position highlights, guide, score and print selection. Changing the editor mode, entering setup or having a result to dismiss uses the usual render. The [large project check](scripts/selection-profile.mjs) measures click through layout, verifies all 12 positions and requires zero discarded boards across ten choices.

For a selection or **Keep step**, `commitPractice` records the change type against the previous snapshot in a `WeakMap`. Undo and Redo can patch that same view if the passage and workspace still agree. `syncScoreLock` updates the cached plan even when folded. A lock during Build up changes the feasible orders, so it gets a full refresh. [Profile this path](scripts/selection-profile.mjs) with the score open and verify the same SVG survives.

Project drafts stay independent. The [model](src/model.js) copies ordinary project data with a reference map and falls back to native cloning for unusual fields. [Storage](src/project-storage.js) compares the actual current text with the last observed save to detect another tab. It can reuse validation of the previous serialized bytes on immediate Undo. Object identity would be unsafe because a draft can change in place.

### Generate a playable pattern

Choose a goal, then press **New pattern**. The goal sets constraints. `runGeneration` delegates to `createGeneration`. Keep one active worker and a project snapshot. A replacement cancels the old worker. A stale message cannot commit, restore focus or overwrite a later error. Opening a dialog cancels the pending render so a file selection or note survives. Practice chooses only settings flagged for variation and advances the seed. A free melody can use a fast walk. A constrained contour prunes unreachable pitches backward from the final step, then picks a path forward. A locked pitch fixes a layer. Rests consume time without advancing the melodic contour. Structured sequences use offsets in the collection, so a third can span three or four semitones.

The worker sends a candidate or a reason for failure. The app checks request identity and the starting snapshot before committing. A cancelled request or a late result after an edit cannot replace the user's newer project. The JSON snapshot preserves edits and locks that a seed alone cannot reproduce.

### Count a level and jump to a pattern

Start in **Practice → Build up**. `changeLadder` stores `{pool, size, kind, start, rank}` under `practice.ladder`. Zero rank means preview. The [view](src/build-up-view.js) and generation worker share [one planning function](src/build-up.js). Start with playable positions from the instrument and chosen strings. Group by sounding MIDI pitch so two fingerings of C4 count once. Choose a window of `n` pitches and plan `k` steps. A kept step fixes a particular pitch at that index and retains its exact original event.

| Order | Count if every jump fits and nothing is kept | n = 4, k = 3 |
| --- | --- | ---: |
| Low to high | C(n, k) | 4 |
| Any order | n! / (n − k)! | 24 |
| Allow returns | n × (n − 1)^(k − 1) | 36 |

The first two match [combinations and permutations](https://docs.python.org/3/library/itertools.html#itertools.combinations) on distinct, sorted inputs. The last allows a return only after a different note. With real jumps and locks the formulas are upper bounds. The [counter](src/combinations.js) memoizes legal suffix counts.

```text
ways(step, last, used) =
    1                                      if step == k
    sum ways(step + 1, i, update(used, i)) for each legal next pitch i
```

Only permutations need the ten-bit used set. Rising groups require `i > last`. Returning orders require `i ≠ last`. Each transition checks the fixed step and semitone gap. At most `O(k n²)` work is needed without a mask. With a mask the step equals the number of set bits, so an upper bound is `O(n² 2ⁿ)` work and `O(n 2ⁿ)` stored counts. The largest total is 10 × 9⁹ = 3,874,204,890. Keep counts in a JavaScript Number, never a signed bitwise accumulator.

To retrieve rank 7 with four pitches and three distinct steps, count the six orders starting on the first pitch. Skip that whole branch, subtract six and take rank 1 in the next branch. After counting, retrieval takes at most `k × n` branch checks. The player view rotates the starting branch at each depth to introduce the new pitch early. This changes ordering without changing membership. The worker commits only against the original project snapshot.

On the default guitar in C major with a seven-semitone limit, the nine levels use 2 through 10 pitches and `[2,2,3,3,4,4,5,5,6]` steps. Any order has `[2,6,24,60,288,518,2392,3812,16812]` results. Treat the count as variety. Physical ease, recall and speed vary by player. The [challenge point framework](https://pubmed.ncbi.nlm.nih.gov/15130871/) motivates separating task demands from learner skill. Compared with [speed training](https://www.soundslice.com/help/en/player/basic/286/speed-training/), ToneDef also offers a change in pitch choices at a fixed tempo. Three self-reported clean passes offer a choice. The level schedule is a design hypothesis for [hands-on testing](docs/PLAYTEST.md).

### Retune a chord

Suppose two strings move from MIDI 38 and 43 to 40 and 45. The original notes are B2 at fret 9 and G2 at fret 0. G2 can now use only the first string. Assigning B2 there first would strand G2. **Keep sounding pitches** gives B2 the second string at fret 2 and G2 the first at fret 3.

`refinger` considers all feasible strings for each pitch. A bit mask records used strings. Each bit added assigns one note, so the mask also identifies the next row. Memoization bounds the search at 4,096 states for 12 strings. The cost prioritizes total fret movement and then counts changed strings. Locked positions are protected. The cost cannot infer a player's hand size, fingering technique or comfort.

### Reduce movement across a passage

Play C3 on string 5 fret 3, then string 6 fret 8, then string 5 fret 3 again. Select only the middle step. Its neighbors still count, so moving it to string 5 fret 3 reduces the score from 32 to 0. Pitch, spelling and duration survive. Locking it prevents the change.

The [solver](src/fingering.js) enumerates legal positions by MIDI value. It preserves physical strum order and tries each combination of strings once per distinct shape. Six voices over twelve strings have at most 924 ordered assignments. Original positions remain available. A rest leaves the hand state intact. An open string updates the string center and carries forward the last fretted center.

```text
D(step, center) = min over previous centers and shapes ending here
                 [D(previous step, previous center) + travel + shape cost]
```

Doubled fret and string centers retain half positions. Travel costs two points per string or fret and four per fret beyond the first three. Stretch costs four per fret of span, gaps two per skipped string. Break ties by fewer changes and backtrack only for a strict improvement. This extends the [weighted movement approach](https://www.jstage.jst.go.jp/article/ieejeiss/124/7/124_7_1396/_article/-char/en) to chords. The weights are heuristics.

### Turn positions into a hand diagram

The position search tests new shapes against reach limits. A separate pass assigns [finger numbers](https://www.fender.com/articles/chords/how-to-read-a-chord-chart) to the current or suggested passage. Sort the held notes by fret, then by physical string. Enumerate ordered fingers 1–4. A barre may pass below a higher fretted note, but cannot cross a sounding lower or open note. For F major, frets 1, 3, 3, 2, 1, 1 from low to high can share the index on fret 1. The next pass minimizes changes of hand position along the line. An unsupported shape gets an explanation.

For scale length L, spacing from fret a to b is `L × (2^(-a/12) − 2^(-b/12))`. Start at 648 mm for guitar or 864 mm for bass. [Measure the scale](https://www.stewmac.com/fretscales) or double the nut-to-12th-fret distance. The default limit is 105 mm and four gaps. Shorter reach uses 72 mm and three gaps. `exampleReach` rounds a familiar span up to a tenth of a millimetre so the example still qualifies. Open and capoed strings need no finger. These estimates omit neck width, wrist angle and technique. Only an explicit save writes four preferences for that instrument family.

`stepOptions` checks one step independently. It can show a reachable alternative that would raise the passage cost. The player can apply just that position and Undo it. When there is no placement, the guide identifies a lock, an ordering constraint or a specific failed example. A rejected example need not explain every other rejection.

Look for [anchor fingers](https://www.justinguitar.com/guitar-lessons/how-to-use-anchor-fingers-b1-109) in [hand.js](src/hand.js). Preserve candidate grips with different shared contacts even if their hand centers agree. Reward keeping the same finger on the same fret with the same outer string endpoints. A barre can stay while fingers above it change. `fingerChange` derives keep, move, lift and place from the selected grips. The first step in a passage has no incoming instruction. A rest or open shape leaves no fingers to keep. **Smallest fret gap first** sorts alternatives by millimetres, then movement. String spacing and individual anatomy remain unmodelled.

### Read and edit rhythm

[Standard notation](https://www.w3.org/2021/06/musicxml40/tutorial/notation-basics/) is derived from the same 96 ticks per quarter as playback and MIDI. `scorePlan` splits each duration at bar lines. Within a bar a small table finds a low-cost sum of conventional values. Ties join pieces of the same sounding event. Unsuitable lengths retain an exact tick label. `staffLayout` maps spelled pitches to lines, adds an octave to written guitar and bass pitches and places an octave indicator under the clef. A transparent keyboard button spans all fragments of its event.

The rhythm pass preserves compound pulses, groups mixed 3:2 values within the bar and keeps exact ticks for unsupported lengths. Staff and tab share the same horizontal positions. A [string number](https://www.w3.org/2021/06/musicxml40/musicxml-reference/elements/string/) and [fret number](https://www.w3.org/2021/06/musicxml40/musicxml-reference/elements/fret/) preserve physical identity even for unisons. ToneDef counts frets from the nut. Parentheses continue a hold. A blank column is silent.

A [text alternative for a complex graphic](https://www.w3.org/WAI/tutorials/images/complex/) can share its source data. **Words** and print both call `stepWords` once per original event. Divide duration by the metronome pulse from playback. Keep unfamiliar fractions exact in ticks. Printed systems can split a held event into several fragments. Mark continuations and restate altered pitches when a new line begins inside a bar. A tick-only placeholder cannot set the accidental state. Compare [LilyPond’s accidental rules](https://lilypond.org/doc/v2.26/Documentation/internals/scheme-functions) when changing this policy.

On [beforeprint](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Media_queries/Printing), rebuild only the chosen steps as printable lines with their original step numbers, bar and pulse. The browser paginates these lines. `afterprint` removes the temporary markup. The saved pattern never contains SVG or page breaks.

### Compare a single note

From **Find C on the neck → Try on your instrument**, `noteLists` resolves string 2, fret 1 on a standard guitar to C4. A passage expands each chord into string targets and skips rests. The estimate uses pitch alone, so a different position producing the same C4 can also match. [Playing by ear](https://www.fender.com/online-guitar-tuner/) stays available without input permission.

1. Only a press of **Use microphone** requests [getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia). An unanswered request expires in the app after 45 seconds. Each request owns a session object. If a late grant no longer owns that session, [stop every track](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/stop) immediately.
2. Connect input to an analyser. There is no recorder or speaker connection. Every 80 ms, look at roughly 120 ms of recent samples. An adaptation of [YIN](https://pubmed.ncbi.nlm.nih.gov/12002874/) estimates the period independently of the expected pitch. Find the first reliable minimum of the normalized difference between a window and its delayed copy. Refine the period with a parabola and divide sample rate by period. For a strong overtone, check whether a longer period fits the waveform substantially better at fractional sample offsets. Refine over several cycles when space permits. See [the synthetic comparison](scripts/pitch-profile.mjs).
3. Reject quiet or unstable input. Take the median of three consistent estimates. Compute `1200 × log2(heard / target)` cents. Only the rounded result within ±15 is a match. Keep changing numbers outside the [spoken status](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html). Optional automatic advance needs five matching readings. Repeated notes also require two quiet readings. An unclear sound does not count as a release.
4. Close the input on cancel, hiding the page, interruption, a reference sound or three minutes of listening. Leave the project and self-ratings untouched. [Browser fixtures](scripts/note-checks.mjs) substitute a Web Audio stream before navigation so the test cannot open a hardware microphone.

For a real split into three, `rhythmEdit` makes independent attacks of 32 + 32 + 32 ticks from one quarter, giving each copy fresh event and note IDs. It returns validated music and adjusted passage bounds to one Undo transaction. Later alternate strokes follow their new step numbers. Independent rhythmic voices would require a new timing model.

### Match by ear or review a passage

In Learn, choose one string and **Match by ear**. `recallTargets` collects scale pitch classes reachable on the enabled, visible neck, including the capo position. A correct pitch class on the wrong string counts as a miss. In Practice, **Recall melody** slices the chosen inclusive passage, drops silent events and keeps the original step numbers. An octave substitution fails here.

Each question can be solved once. A failed attempt or **Show me** marks it for review. Review starts a fresh round over the missed questions. Repeated melody notes remain separate. Only an attack counts, so slide and bend updates cannot submit a stream of guesses. Saving is explicit. A saved set keeps just the questions and spelling context. Replay checks the actual tuning and available strings before starting. Removing solved questions replaces the reviewed row with a new key, so an older browser tab cannot delete a newer review by accident.

### Save and revisit a self-check

**Needs work at 80 → Clean at 75 → Finish & save** leaves a target at 80. The coach snapshots the entire project at the last rating. A change of passage preserves that draft until discard, a new start or page exit. Finishing writes one session with an ordered attempt log, first tempo, range, last rating time, elapsed seconds and optional note. The project schema and seed stay unchanged.

[IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB) serializes the capacity check and insert in one write transaction. Wait for [transaction completion](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction/complete_event) before discarding the draft. A failed write keeps export and retry available. A confirmed clear covers the loaded library, including filtered pages. A later addition in a different tab keeps its own key.

`scan` reads four records at a time in key order. It schedules the next request while the transaction is active. The archive view renders five cards per page. Search keeps the original row indexes for actions. Recommendations and exports still need the whole library, bounded at 100 entries. If that limit grows, consider a separate index of summaries.

Restoring a file first checks its size, format and every entry. Only valid, distinct additions reach the preview. At confirmation a fresh read in the write transaction checks duplicates and capacity again, so another tab can save safely. Any failed insert aborts the whole batch. [Revision checks](scripts/revision-checks.mjs) inject a failure during the second insert and verify the first one rolls back. History contains complete projects and player notes. Question archives contain neither.

For review, traverse by rating time, newest first. The musical key includes tuning, capo, tonality, meter, physical positions, slot lengths and effective strokes. An alternate stroke uses the original pattern index. Random IDs, names and display changes do not affect a match. Keep the last rating per music and tempo. A newer clean pass at 80 retires the retry. Reopening selects the first step of the stored passage and loads it through the ordinary commit path.

This builds on the explicit practice log in [Soundslice](https://www.soundslice.com/help/en/player/notebook/283/practice-tracking/). Recommendations follow the player's ratings. [A study of piano motor learning](https://pubmed.ncbi.nlm.nih.gov/28800631/) illustrates why a generic spacing schedule needs testing before making claims about an instrument.

### Listen and respond

`playbackPlan` converts ticks using `60 / tempo / 96`, preserving original event indices for alternate strokes. **Listen → play** appends a second turn with silent guide notes and a click. Each turn starts its own pulse, even for an off-beat passage. A 6/8 count-in has two dotted-quarter pulses. A 7/8 count-in has seven eighth-note pulses.

The JavaScript timer wakes about every 20 ms to queue up to 120 ms of audio against `AudioContext.currentTime`. Integer beat indices prevent extra clicks from accumulated rounding. After a stall, expired attacks are dropped. Stop invalidates pending audio initialization and releases voices. Plucked voices share four possible wavetables per context. Every attack owns its filter and gain. See [the synthesis and MIDI guide](docs/GUITAR-PLAYBACK.md).

Each [touch pointer](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events/Multi-touch_interaction) owns a voice on one distinct string, up to four at once in Learn and Practice. Key gestures and challenge answers stay separate. Capture loss or cancellation releases the voice. **Swipe to scroll** leaves panning to the browser and uses ordinary taps for audition. If the [audio context stops running](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/state), invalidate pending attacks and stop the transport. A new play action can restart it.

The same attack plan feeds format-0 [MIDI export](src/midi.js). Multiply written ticks by 20 and round only individual strum offsets. Convert absolute boundaries to delta times when emitting bytes. Separate string channels let two notes of the same pitch stop independently. A swing pair of 64 and 32 ticks becomes 1,280 and 640 ticks at 1,920 ticks per quarter.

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
npm.cmd install --prefix $tools --no-audit --no-fund --package-lock=false playwright@1.57.0 axe-core@4.11.4
& "$tools\node_modules\.bin\playwright.cmd" install chromium firefox webkit
$env:TONEDEF_PLAYWRIGHT_PATH = "$tools\node_modules\playwright\index.mjs"
$env:TONEDEF_AXE_PATH = "$tools\node_modules\axe-core\axe.min.js"
npm.cmd run test:browser
```

For the Firefox and WebKit workflow, serve the build with `npm run preview` and run `node scripts/check-portability.mjs` in a second shell using the same tooling paths. CI runs this in a separate Ubuntu job. [Automated accessibility checks](https://playwright.dev/docs/accessibility-testing) cover representative states. The separate [NVDA job](.github/workflows/screen-reader.yml) runs [Guidepup](https://www.guidepup.dev/docs/screen-reader-testing/testing-nvda) on a disposable Windows machine. For real instruments, touch gestures and comprehension, use the [hands-on plan](docs/PLAYTEST.md).

- Start with `node --test tests/recall-round.test.mjs` to debug scoring. On a constrained computer use `node --test --test-concurrency=1 tests/*.test.mjs`.
- Set breakpoints in `commit`, the worker message handler and `Player.playPlan`. Inspect the event ID, absolute fret, MIDI value and scheduled start separately.
- [Browser checks](scripts/check-layout.mjs) serve the built app and a historical comparison using a local ephemeral port. Screenshots and measurements land in `test-results/compact-ui/`. A shallow clone may lack the comparison commit. The [keyboard probe](scripts/mobile-focus-checks.mjs) checks focused controls against both fixed bars, following [WCAG focus visibility](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum).
- Add new public modules to [the build allowlist](scripts/build.mjs). Unexpected files in `dist/` stop the build. Move them aside and rerun. [Pages](.github/workflows/pages.yml) publishes only main after application, Chromium and portability checks pass. On the deployed commit rebuild and run `npm run verify:live` for the HTTPS byte comparison.

## Rebuild milestones and exercises

| Stage | Implement or modify | Independent acceptance check |
| --- | --- | --- |
| 1 | Write pitch conversion, 12-bit masks and spelled intervals | B♯3 and C4 both equal 60. C–F♯ and C–G♭ span six semitones with different interval names. |
| 2 | Draw the neck and implement chord editing | Standard string 5 fret 3 and string 6 fret 8 both play C3. Save and reload, edit one position and undo that edit without moving the other position. |
| 3 | Add the seeded melody search and a rhythm recipe | The same seed and constraints yield the same positions. A locked event keeps its duration. Impossible constraints leave the original intact. See [exercise tests](tests/exercises.test.mjs). |
| 4 | Add guide playback, then the response pass | Simulate the clock in [these tests](tests/audio-clock.test.mjs). All eight meters count exactly one bar at every integer tempo from 30 to 240. |
| 5 | Add string challenges, then review only missed steps | Match one pitch in the wrong register. Check that note recall accepts it and melody recall rejects it. A hint puts exactly that question in review. |
| 6 | Add persistence, error recovery and the responsive workspace | Reject a delayed import after closing Projects. Simulate a full store. Export the unsaved work, restore write access and retry. Compare the JSON using [storage checks](scripts/storage-checks.mjs). |
| 7 | Implement a passage optimizer | Reproduce 32 → 0 above. Compare short paths to brute force with [fingering tests](tests/fingering.test.mjs). |
| 8 | Keep self-checks separate from project storage | Rate 80 and 75, reload and verify that only 80 needs review. Abort a successful insert before commit. See [history checks](scripts/history-checks.mjs). |
| 9 | Render and export one pattern | Check pitch after a slide, silence after Stop and two open-string unisons on separate MIDI channels. Inspect [signal checks](scripts/sound-checks.mjs) and [file tests](tests/midi.test.mjs). |
| 10 | Teach a hand shape | In [hand tests](tests/hand.test.mjs), compare low F, a partial barre and a capo. Confirm an open string interrupts a barre. |
| 11 | Restore saved reviews | Import the same archive twice. The second preview must offer zero additions. Simulate an interrupted write and retain all prior entries. |
| 12 | Add a rhythm | Split one quarter into three. Verify three 32-tick attacks, unchanged overall time, a matching staff and a single Undo. See [score tests](tests/score.test.mjs). |
| 13 | Replace a pending search | Deliver callbacks in reverse order in [controller tests](tests/generation-controller.test.mjs). Only the latest request may commit. |
| 14 | Estimate one pitch | Check the [synthetic plucks](tests/pitch.test.mjs). Transpose by an octave and expect a mismatch. Grant a delayed request after closing and verify the input track ends. |
| 15 | Personalize a hand shape | Change scale length with fixed frets. Verify the width changes proportionally and a saved guitar choice leaves bass alone. See [reach tests](tests/hand-profile.test.mjs). |
| 16 | Print one passage | Compare the tab of the [two bass positions](docs/examples/bass-C.json). Both pitches are C2. The fret numbers must differ. Check the [printed score tests](tests/score-print.test.mjs). |
| 17 | Build a four-note level | Enumerate independently and compare all 4, 24 and 36 orders. Lower the jump, lock one step and repeat the [rank tests](tests/build-up.test.mjs). |
| 18 | Read a tied note in words | Compare a step that crosses a bar with [the print tests](tests/score-print.test.mjs). Hold once for the full duration. |
| 19 | Optimize Undo | Run `node scripts/project-profile.mjs` with an optional earlier build directory. Check snapshot isolation, rejected writes and exact recovery before comparing medians. |

To add a rhythm, update the schema choice list and `RHYTHM_PATTERNS`. Add the counting cue and cycle in ticks. Verify even spacing, locked slots, rests and seeded choices with [rhythm tests](tests/rhythm.test.mjs). Preserve existing IDs because saved projects refer to them.

To add a scale, pair semitone offsets with diatonic degrees in `SCALE_DEFS`, preserve existing preset order and test all 12 tonics. To add a setting, update `SCHEMA`, default and migration behavior, its UI and validation tests. For new UI-only feedback prefer session state. For a new instrument with continuous pitch, replace the discrete position model before reusing its fret search.

## Further reading

[Web Audio scheduling](https://web.dev/articles/audio-scheduling) explains the two clocks. [MDN's Web Storage guide](https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API/Using_the_Web_Storage_API) covers quota and availability errors. [WCAG label in name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html) explains why the spoken control name includes visible text. [Retrieval practice research](https://pubmed.ncbi.nlm.nih.gov/18276894/) motivates retesting missed material. It studied vocabulary. Learning outcomes for ToneDef still require musician testing.
