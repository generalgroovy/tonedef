# Deployment and rollback

## 1.18.0 · build up one note at a time

[Open ToneDef](https://generalgroovy.github.io/tonedef/) · [Hosted build](https://generalgroovy.github.io/tonedef/build.json) · [Candidate browser and build checks](https://github.com/generalgroovy/tonedef/actions/runs/53179209167) · [Windows NVDA](https://github.com/generalgroovy/tonedef/actions/runs/53179209127) · [Main releases](https://github.com/generalgroovy/tonedef/actions/workflows/pages.yml?query=branch%3Amain)

[Candidate b3984fd](https://github.com/generalgroovy/tonedef/commit/b3984fdc4251bc8055779eaba3fd1dd61ffdc8b1) passed all four checks. The 59 runtime files have SHA-256 `5ee4539d30ba5cae6ec5c10c0ed8c84f13b9b292d9c5954cc484fa7644544fe8`. Documentation updates the source revision in the manifest. The project keeps version 2 with an optional `practice.ladder` object. Both archive formats are unchanged.

| Check | 1.17.0 at 6445e2f | 1.18.0 candidate |
| --- | ---: | ---: |
| Node tests | 205 | 231 |
| Chromium checks | 34 | 36 |
| Focus reports from Windows NVDA | 9 | 13 |
| Synthetic probes within 10 cents of input | 571 / 990 | 990 / 990 |
| Covered controls in 30 Tab stops, portrait then landscape | 7 and 11 | 0 and 0 |
| Keep step and Undo, score closed | 96.5 ms | 14.3 ms |
| Keep step and Undo, staff and tab open | 231.4 ms | 19.5 ms |
| Edit and save a large project in memory | 18.41 ms | 9.87 ms |
| Immediate Undo and save in memory | 4.00 ms | 0.83 ms |
| Immediate Redo and save in memory | 3.52 ms | 0.85 ms |

**Pattern coverage.** [Exhaustive tests](../tests/build-up.test.mjs) compare 144 small cases against every word of the given length, both traversal orders and direct access through the largest supported rank, 3,874,204,890. [Touch and persistence checks](../scripts/build-up-checks.mjs) include progression, self-checks, returning to a saved level, hiding hints, a conflicting kept step and a direct jump to pattern 108. A separate local Chrome check at 375 × 790 selected all nine levels, then jumped to 3,874,204,890 with ten notes, ten steps, returns and all jumps allowed. Reload, wrap and Undo preserved the expected patterns. Firefox 144.0.2 and WebKit 26.0 also exercised these controls, finger changes, staff and text steps. NVDA reported Build up, Level, Make pattern and Words. An [earlier run](https://github.com/generalgroovy/tonedef/actions/runs/53178587147) found a partly covered toolbar when centering the words list. The score now reserves space for the fixed bars, and the test checks the buttons before running axe. The [keyboard test](../scripts/mobile-focus-checks.mjs) uses 320 × 568 and 640 × 320 after opening More. The earlier tall panel stop is excluded from the control counts.

**Signals.** Run `node scripts/pitch-profile.mjs` with an optional earlier build directory. Each of five signal families uses 198 probes over MIDI 23–88 at 44.1, 48 and 96 kHz with detuning up to 22 cents. The old detector missed the fundamental on both overtone-heavy sets and fell outside tolerance on 23 noisy probes. The new detector passed these particular fixtures. [Browser checks](../scripts/note-checks.mjs) use a virtual stream for permission, pitch messages, silence and shutdown.

**Timing.** Medians on this Windows machine measure different parts of the work. Local Chrome at 1280 × 840 used 128 twelve-note steps and 444 fret buttons, alternating Keep and Undo on the first step through forced layout. Ten actions with the score closed and six with staff and tab open replaced the board 10 and 6 times before, zero after. Both restored the same project. The [browser regression](../scripts/selection-profile.mjs) checks the board, score and saved project.

[Model timings](../scripts/project-profile.mjs) used Node 24.18.0, a 133,209-byte project, 12 warmups and 60 alternating samples per version. Seven decodes of a 2,667,374-byte archive of 20 self-checks had medians of 140.80 and 133.34 ms. The slowest decode rose from 322 to 745 ms on this busy machine. A separate repeated-shape probe over 128 steps took about 4.2 → 5.2 ms for six notes and 9.8 → 6.0 ms for twelve. Neither small sample establishes consistent latency. Times exclude real device storage.

**Release and recovery.** Only main publishes after application and browser jobs pass. The Windows job runs separately. Build clean main and run `npm run verify:live` to compare each served file and the manifest. For rollback, revert the release commits on a branch and repeat the checks. Export current projects and libraries first. Version 1.17 can read the ordinary events but has no Build up controls. See the [hands-on plan](PLAYTEST.md) for the open checks on human learning, actual instruments, phones, assistive use, teaching, printed output and slower hardware.

## 1.17.0 · practise with your instrument

[Open ToneDef](https://generalgroovy.github.io/tonedef/) · [Hosted build](https://generalgroovy.github.io/tonedef/build.json) · [Candidate browser and build checks](https://github.com/generalgroovy/tonedef/actions/runs/53156825951) · [Windows NVDA](https://github.com/generalgroovy/tonedef/actions/runs/53156825949) · [Main releases](https://github.com/generalgroovy/tonedef/actions/workflows/pages.yml?query=branch%3Amain)

[Candidate f5ac8a0](https://github.com/generalgroovy/tonedef/commit/f5ac8a0b7a0a3b686619964fe38c5b87b09fe814) passed all four checks. The 56 runtime files have SHA-256 `7a689b2ccc0f2bbffc02eb2c77eff0a7dbb1f1ea072212a67598e04fe13514f0`. The documentation commit updates the revision in the manifest. The release preserves the existing project format and both archive formats. Microphone comparison requires a deliberate request. No audio or pitch results are saved.

| Check | 1.16.0 at aa20873 | 1.17.0 candidate |
| --- | --- | --- |
| Node | 185 tests | 205 passed |
| Chromium | 31 checks | 34 passed, including touch, note input and full-size step selection |
| Firefox 144.0.2 and WebKit 26.0 | Practice, MIDI, fingers and rhythm | Also checked individual positions, measured reach and tab |
| Windows NVDA | Five focus reports | Nine, including the microphone button, tab and print. The challenged fret announced string and fret without pitch or key hints. |
| Select 10 steps on a 12-string project | Board rebuilt 10 times, median 116.15 ms | Zero rebuilds, median 33.25 ms |
| Open 100 large self-checks | 100 cards, 940 modal elements | 5 cards, 83 elements |
| Median largest gap in the history timer | 367 ms | 34 ms |

**Measurement conditions.** [Step selection](../scripts/selection-profile.mjs) used local Chrome at 1280 × 840 with 128 twelve-note steps, alternating locks and 444 fret buttons. Timings cover click through forced layout. A previous local 1.17 run measured 27.05 ms and the candidate CI run measured 15.7 ms. The regression checks work avoided and correct selection because elapsed time varies with system load.

The history comparison substituted the 1.16 archive modules in the same local app at 390 × 844. It opened 100 synthetic sessions with 128 twelve-note steps each (13,338,344 bytes) three times per version. A 5 ms timer measured the largest gap during each open. Median total opening time was similar, 592 ms then 583 ms. The main gain was shorter pauses. The full collection is still read for review. [Archive checks](../scripts/revision-checks.mjs) cover paging, filtered actions, export, concurrent writes and failure recovery.

**Limits.** [Pitch tests](../tests/pitch.test.mjs) used 234 synthetic samples across 44.1, 48 and 96 kHz. Worst deviation was 5.41 cents on those signals. [Input checks](../scripts/note-checks.mjs) used an isolated virtual stream, including denied and late permission and page exit. [Touch checks](../scripts/touch-checks.mjs) used emulation. Chromium generated PDFs and both example sheets were inspected. Human learning, real instruments and microphones, physical phones and printers, independent assistive use and musical engraving review remain open in the [playtest](PLAYTEST.md).

**Release and rollback.** Only main publishes after the application and both browser jobs pass. The Windows job runs separately. Build the clean main commit and run `npm run verify:live` to compare each served file and the manifest. To roll back, revert these commits on a branch and repeat the same checks. Keep exported libraries. Version 1.16 ignores the new local hand and scrolling preferences.

## 1.16.0 · from a first note to a written passage

[Open ToneDef](https://generalgroovy.github.io/tonedef/) · [Hosted build](https://generalgroovy.github.io/tonedef/build.json) · [Candidate browser and build checks](https://github.com/generalgroovy/tonedef/actions/runs/53150473865) · [Spoken control check](https://github.com/generalgroovy/tonedef/actions/runs/53150473781) · [Main releases](https://github.com/generalgroovy/tonedef/actions/workflows/pages.yml?query=branch%3Amain)

The [candidate at 95bc823](https://github.com/generalgroovy/tonedef/commit/95bc823af63cd7ecceaa21f4802107e81a283837) passed the application, layout, browser compatibility and NVDA jobs. Its 50 runtime files have SHA-256 `cc3fa7b180c2e80cf6f7e15b5396fa19eec0f06831b6f696679207ea0ee1f096`. The following documentation and practice files stay outside `dist/`. The final commit changes the source revision in the manifest.

| Check | 1.15.0 at c04a6b9 | 1.16.0 candidate |
| --- | --- | --- |
| Node tests | 161 | 185 passed |
| Chromium checks | 27 | 31 passed, including large print, saved questions, archive rollback, barres and triplets |
| Firefox 144.0.2 and WebKit 26.0 | Practice and MIDI workflow | Also ran finger guide and rhythm editing |
| Spoken controls | Automated rule checks | Windows NVDA reported five focused controls including string 1 fret 0, the new first action, Practice, finger guide and staff |
| Loop with 78 fret buttons | 10 board replacements over 9 observed changes | 0 replacements over 7 observed changes, original buttons still connected |
| Review and restore | History exported only, missed questions in memory | Both libraries restore separately with duplicate and capacity checks |

For the local board comparison, a mutation observer counted removed `.board-scroll` elements during the built-in chord progression at 120 bpm, one quarter per step, chord-relative colors, 1280 × 840. The runs observed different numbers of changes. This measures DOM replacement, not frame rate. The [durable regression](../scripts/access-checks.mjs) also checks selected positions and the staff highlight against the playing event.

[Restore checks](../scripts/revision-checks.mjs) cover an invalid item, a second-write abort, a competing writer, delayed reads, reloading and explicit retirement of solved questions. [Hand tests](../tests/hand.test.mjs) include 1,024 small five-string shapes. The [score tests](../tests/score.test.mjs) check exact timing and protected edits. Both [example projects](PLAYTEST.md) were imported, inspected on the neck and staff, split and undone with a 424 px emulated touch viewport.

**Evidence limits.** NVDA was asked to announce system focus on a disposable Windows runner. That does not establish independent screen-reader usability. Rendered audio and software measurements cannot establish sound quality on personal speakers. Physical Android, iOS, guitar and bass trials and human learning outcomes remain open. See the [hands-on plan](PLAYTEST.md).

**Release and rollback.** Only main publishes, after application, Chromium and portability jobs pass. The Windows speech check runs separately. From a clean checkout build and run `npm run verify:live` to compare each served file and the revision. For rollback, revert release changes on a branch and repeat the same checks. Keep exported libraries. Version 1.15 can read projects and its self-check store, but has no UI for the new question store.

## 1.15.0 · return to a passage

[Open ToneDef](https://generalgroovy.github.io/tonedef/) · [Hosted build](https://generalgroovy.github.io/tonedef/build.json) · [Candidate checks](https://github.com/generalgroovy/tonedef/actions/runs/52928684779) · [Main releases](https://github.com/generalgroovy/tonedef/actions/workflows/pages.yml?query=branch%3Amain) · [Rebuild guide](../LEARNING.md)

The [candidate at 698f183](https://github.com/generalgroovy/tonedef/commit/698f18343f9062739f53696240e9d0c2f10751f3) passed all three verification jobs. Candidate branches skip deployment. The runtime has **38 files** with SHA-256 `b13f7a66b19a827869ff02b367562c832b122389155daa02567595cbd38a3c50`. The following documentation commit changes the source revision recorded in the manifest.

| Check | 1.14.0 at 809acf6 | 1.15.0 candidate |
| --- | --- | --- |
| Node tests | 135 | 161 passed |
| Chromium checks | 24 | 27 passed, including 320–2560 px layouts, history recovery and offline audio |
| Practice workflow on other engines | No release gate | Firefox 144.0.2 and WebKit 26.0 passed |
| Rated passage after reload | Lost | 80 bpm retry retained after 75 bpm clean, resolved by 80 bpm clean |
| Rhythm choices and file exchange | 4 rhythms, JSON, tab and Markdown | 8 rhythms and format-0 MIDI in addition to earlier exports |
| C3 across strings 5 → 6 → 5 | Manual editing | Middle note moved to string 5, estimated movement 32 → 0, Undo kept the passage |
| Picked, fingerstyle and bass fourth/fundamental amplitude at MIDI 52 | 0.081 for each in the local comparison | 0.33, 0.14 and 0.12 in the Chromium check |

The [practice flow](../scripts/practice-workflow-checks.mjs) verifies saved spelling, cancellation, Undo, passage and tempo recovery, safe display of typed notes, generation, downloads and deletion. The Chromium job also checks five surfaces with axe. Local checks covered those surfaces at 320, 390 and 1280 pixels. [Storage tests](../scripts/history-checks.mjs) simulate an aborted transaction and a competing tab. A separate local capacity test added 100 concurrent saves to one existing record. Exactly one save was rejected, 100 unique records remained and the first survived.

[Signal probes](../scripts/sound-checks.mjs) at 48 kHz measured at most 0.15 cents of pitch error over four probes, including a slide. A twelve-string unison peaked at 0.46 of full scale. These checks cover selected synthesized signals. Physical input, assistive technology, listening quality, ergonomics and learning outcomes require human trials.

To reproduce the release, use the [build instructions](../LEARNING.md#build-test-and-debug), check the main workflow and run `npm run verify:live` from its clean build. In a disposable browser profile, save a retry, reload, review, undo a fingering change and export MIDI. Revert by creating a normal revert commit, rerunning the same checks and comparing the resulting hosted bytes. Export history before switching versions. The earlier app cannot display these session records.

## 1.14.0 · practice, retuning and recovery

[Open ToneDef](https://generalgroovy.github.io/tonedef/) · [Public build manifest](https://generalgroovy.github.io/tonedef/build.json) · [Main publication history](https://github.com/generalgroovy/tonedef/actions/workflows/pages.yml?query=branch%3Amain) · [Implementation guide](../LEARNING.md)

The [verified candidate](https://github.com/generalgroovy/tonedef/actions/runs/52523395215) at `8e50ace` passed the clean installation, syntax checks, 135 tests and the built-app Chromium suite. Browser coverage includes the original 21 layout and interaction contexts from 320 to 2560 pixels plus three focused runs for recall, recovery and keyboard/mobile workflows. A local Windows full-suite attempt timed out during playback. The complete Ubuntu run passed. Touch input was emulated. These checks do not establish human listening quality, ergonomics or learning outcomes.

| Check | 1.13.1 baseline at `433c0aa` | 1.14 candidate |
| --- | --- | --- |
| Automated application and build tests | 113 | 135 |
| Extra count-in clicks in a simulated sweep of 8 meters × 211 tempos | 127 affected cases | 0 |
| Expired clicks queued after a simulated 20-second stall at 120 bpm | 39 | 0 |
| Named library at capacity | Oldest copy evicted on next save | Explicit export and confirmed deletion |
| Retuning a chord with two competing string choices | Success depended on entry order | Assignment checked against 250 brute-force cases |

Expected content hash for the 30 runtime files is `2f7d0c49daf204d6ebeb351c2c88dd24aca950ab29cee553d42b81090fefcc9d`. The final documentation commit changes the source revision in the manifest. The content hash excludes that manifest and the empty Pages marker.

### Publication checklist

1. Compare the candidate and proposed main runtime. The [Pages workflow](../.github/workflows/pages.yml) requires both the application job and [browser suite](../.github/workflows/layout.yml). Candidate branches skip deployment.
2. From a clean checkout of the published revision run `npm ci`, `npm run build` and `npm run verify:live`. The verifier checks the public manifest, compares all listed bytes over HTTPS and recomputes the content hash.
3. Use a fresh browser context to start an ear challenge, reveal and answer a note, generate a Practice pattern, start and stop playback, reload, and confirm the project remains available. Check the Projects dialog with disposable data only.
4. For rollback, revert the release commits on top of current main and review those changes before pushing. Run both jobs again and compare the resulting manifest with the restored runtime. Preserve local storage and the version 2 saved-project format.

## Historical release 1.13.1, verified 2026-10-12 UTC

Clearer selected-note outlines are deployed to [ToneDef](https://generalgroovy.github.io/tonedef/) from runtime revision `44dfb9d4032e393e3d084ab14937dc9d54944c03`.

- Each note in the selected chord or melody step has a 3px white outline, dark inner border and dark outer edge. The ring retains its footprint and stays crisp when sound glow is present. The current-step legend matches. Interval fills, outside-key dashed borders, chord connections and hidden-answer behavior remain distinct.
- **113 automated tests**, syntax and build checks passed. [Candidate browser regression](https://github.com/generalgroovy/tonedef/actions/runs/38249853746) and [main browser regression](https://github.com/generalgroovy/tonedef/actions/runs/38250317680) passed for this revision across the existing 21 primary browser contexts. Manual local checks covered melody selection changes, chords, playback, hidden answers, and 1280×720 / 390×844 layouts.
- [Pages publication](https://github.com/generalgroovy/tonedef/actions/runs/38250317649) succeeded. All **28 runtime files** and the manifest matched committed bytes over certificate-validated HTTPS. Runtime SHA-256: `294e2ce01733a438ab9f992eb2d1cd8396708602acc988520ded39c51148dcff`.
- Live inspection confirmed 3px outlines on all six selected Fmaj7 notes, no selection outlines on the other pattern positions, playback highlighting and Stop restoring the same selection. Project exports before and after were byte-identical; the browser recorded no warnings or errors.

[Browser report](evidence/selection-outline-layout.json) · [Public byte receipt](evidence/selection-outline-public-runtime.json) · [Live receipt](evidence/selection-outline-live.json) · [Visual rebuild contract](VISUAL-PRACTICE.md)

The release updates the canonical GitHub Pages app. Touch coverage uses browser emulation. Documentation-only commits may follow the runtime revision without changing deployed files.

## Historical release: 1.13.0, verified 2026-10-08 UTC

Navigation and in-place configuration are deployed to [ToneDef](https://generalgroovy.github.io/tonedef/) from runtime revision `bff23d9a4e55a5e99e69001580f2045dab0d59f8`.

- Instrument beside the fretboard opens tuning, Sound and Display tabs inside Learn or Practice. The neck and pattern stay available. Back and Escape return explicitly; each workspace and setup section remembers its disclosures and scroll position for the session. These view preferences never enter project exports or Undo history.
- On stacked layouts, a fixed bottom bar connects Lesson/Choices/Setup, Fretboard and Pattern. It moves keyboard focus with the view, respects reduced motion and accounts for the sticky playback header. The 320px header fits two rows even with Listen & play. Desktop spacing keeps the standard step guide and pattern actions visible.
- Shape next pattern exposes order/rhythm/picking, per-string ranges and pitch/reach/rests as sibling sections. Menu dismissal, focus recovery, touch targets and disclosure indicators are consistent. Setup shares Studio's validation, reconciliation and Undo transactions; no musical schema or runtime dependency changed.
- **113 automated tests** passed, plus syntax and static-build checks. [Candidate browser regression](https://github.com/generalgroovy/tonedef/actions/runs/37745386420) and [main browser regression](https://github.com/generalgroovy/tonedef/actions/runs/37745788111) passed for this exact revision. The 21 primary contexts cover two visual-practice runs, four learner desktop/touch runs and 15 Studio/Arrange layouts from 320 to 2560 pixels. New navigation checks cover keyboard tabs, exact sound Undo, cancelled and confirmed retuning, invalid-value recovery, independent disclosure/scroll memory, section focus, menu dismissal, duplicate IDs, overflow and unchanged saved music. Desktop and narrow screenshots were visually inspected.
- [Pages deployment](https://github.com/generalgroovy/tonedef/actions/runs/37745787834) succeeded. All **28 runtime files**, file list, source revision and build manifest matched committed bytes over certificate-validated HTTPS. Runtime SHA-256: `eeeda0df78a8c52336f0fd6b6afc444ba1940d7440cc149aed0f73e6bbf9a2e1`.
- Live smoke passed on the existing five-step project: in-place setup, all three tabs, keyboard switching, cancelled bass retuning with preset/focus restoration, Back, Learn/Practice disclosure restoration, More dismissal, count-in, pattern playback and Stop restoring the editing selection. Exported backups before deployment and after the live checks were byte-for-byte identical. No browser warnings or errors were recorded.

[Browser report](evidence/navigation-layout.json) · [Public byte receipt](evidence/navigation-public-runtime.json) · [Live interaction receipt](evidence/navigation-live.json) · [Rebuild supplement](NAVIGATION.md)

The release target is the canonical GitHub Pages app. The separately managed portfolio embed was outside this deployment. Browser and emulated-touch checks do not establish physical-device ergonomics, human listening acceptance or learning outcomes. Documentation-only commits may follow the runtime revision without changing the deployed application.

## Historical release: 1.12.0, verified 2026-10-07 UTC

Focused practice is deployed to [ToneDef](https://generalgroovy.github.io/tonedef/) from runtime revision `5123a3defcc3a3dd8db8e6aa7828493a42d039fb`.

- Practice puts New pattern before optional generation details. Shape next pattern retains the deeper rules and random flags. A sticky header keeps Play/Stop available on narrow screens; the 320px header fits two rows.
- A passage can be isolated with exact first/last steps, draggable endpoints or a whole-range grip. Play along uses the guide; Listen → play alternates the guide with a turn over the click. The optional one-bar count-in runs once per start. These session controls leave the saved project intact.
- The step guide connects each physical note/chord to its actual duration, picking and spelled interval from the preceding event. Chords explicitly explain lowest-to-lowest movement. One-step auditions preserve original alternating strokes and display their actual playback scope. Self-checks use the chosen passage and reset when its scope changes.
- **113 automated tests** passed, plus syntax and static-build checks. The new tests cover all supported meters, compound pulse timing, count-in cancellation, exact passage timing, repeated guide/answer scheduling, selection identity and interval explanations.
- [Candidate browser regression](https://github.com/generalgroovy/tonedef/actions/runs/37651820338) and [main browser regression](https://github.com/generalgroovy/tonedef/actions/runs/37652504772) passed for this exact revision. The 21 primary contexts include two visual-practice desktop/touch runs, four learner runs with focused-practice checks, and 15 Studio/Arrange layouts from 320 to 2560 pixels. Native touch sequences, range cancellation, keyboard focus, hidden answers, chord highlighting, empty-pattern recovery and unchanged project data are covered. Final desktop and narrow screenshots were visually inspected.
- [Pages deployment](https://github.com/generalgroovy/tonedef/actions/runs/37652504949) succeeded. All **28 runtime files**, file list, source revision and build manifest matched committed bytes over certificate-validated HTTPS. Runtime SHA-256: `8c8611294b8abd5b0e69fc0f8493b9bcec187a4805e839c365d25489c35af7ca`.
- Live smoke passed on the existing saved project: exact passage steps 2–3, Listen → play, count-in cancellation/restart, Am → F guide playback, Your turn with the Am shape highlighted, and Stop restoring the editing selection. Exported project backups before deployment and after the live checks were byte-for-byte identical. No browser warnings or errors were recorded.

[Browser report](evidence/focused-practice-layout.json) · [Public byte receipt](evidence/focused-practice-public-runtime.json) · [Live interaction receipt](evidence/focused-practice-live.json) · [Rebuild supplement](FOCUSED-PRACTICE.md)

The release target is the canonical GitHub Pages app. The separately managed portfolio embed was outside this deployment. Browser and emulated-touch checks do not establish physical-device ergonomics, human listening acceptance or learning outcomes. Self-checks are self-reported; the response turn retains visual guidance. Documentation-only commits may follow the runtime revision without changing the deployed application.

## Historical release: 1.11.0, verified 2026-10-07 UTC

The learning-path release is deployed to [ToneDef](https://generalgroovy.github.io/tonedef/) from runtime revision `a08f9603910375f8dbeca1ee37cee4ecc8ddb2d4`.

- Six directly selectable lessons connect the notes played to explanations. Pair lessons name exact directional/compound intervals; Chords builds correctly spelled triads on every degree of supported seven-note scales. Stacked layouts move the single feedback card next to the fretboard and provide a direct jump.
- Eight visible practice goals include first notes/pulse and seventh-chord changes, with practice cues and extensions. Optional self-assessment counts three clean passes before offering a 5 bpm increase; exact speed and Undo remain available. Ear matching plays an unnamed target with hints hidden. No instrument recording or automatic performance assessment is claimed.
- **107 automated tests** passed, plus syntax and static-build checks. Triad tests cover all 12 roots and all degrees of every supported seven-note scale; session tests cover reset identity, tempo changes, self-reported streaks and actual-pattern timing.
- [Candidate browser regression](https://github.com/generalgroovy/tonedef/actions/runs/37640497136) and [main browser regression](https://github.com/generalgroovy/tonedef/actions/runs/37641013187) passed. The 21 primary contexts include two visual-practice desktop/touch runs, four Learn/Practice runs with the new learning-path checks, and 15 Studio/Arrange layouts from 320 to 2560 pixels. Existing expressive audio, range controls, exact melody recall, constraints, locks, imports/exports and advanced inventory remain covered.
- [Pages deployment](https://github.com/generalgroovy/tonedef/actions/runs/37641012691) succeeded. All **27 runtime files**, file list, source revision and build manifest matched committed bytes over certificate-validated HTTPS. Runtime SHA-256: `d5b09fc3f67b7eab79604e91cda45f17969dbf3a91ea6e726cbc957eaec2d4eb`.
- Live browser smoke passed: six-topic navigation, C3→E3 major-third feedback, independent pair Play/Stop, B–D–F diminished-triad construction, ear matching with hidden/restored lesson and timeline answers, three self-reported practice passes, 92→97 bpm followed by Undo to92, and pattern Play/Stop with chord lines. The existing five-step pattern remained visible and unchanged. No browser warnings or errors were recorded. The old tab initially retained cached1.10 modules; reloading after the `max-age=600` cache window displayed1.11 correctly.

[Browser report](evidence/learning-path-layout.json) · [Public byte receipt](evidence/learning-path-public-runtime.json) · [Rebuild supplement](LEARNING-PATH.md)

The release target is the canonical GitHub Pages app. The separately managed portfolio embed was not part of this deployment. Browser and emulated-touch checks do not establish physical-device ergonomics, human listening acceptance or learning outcomes. Session results are explicitly self-reported. Documentation-only commits may follow the runtime revision without changing the deployed application.

## Historical release: 1.10.0, verified 2026-10-06 UTC

[ToneDef](https://generalgroovy.github.io/tonedef/) is published from application revision `1d620ad5fc016853091b1000f0b564dd7f6cb551`. [Visual practice](VISUAL-PRACTICE.md) specifies the new behavior and rebuild contract.

- The neck distinguishes outside-key notes, key tones, whole-pattern positions and the current step using size, shape, fill and outlines. Outside-key pattern notes remain visible with a dashed border. Chord connections and interval colors remain available; tonic markers no longer overlap interval numerals.
- Practice length and speed have sliders alongside exact entry. Random bounds and per-string fret windows have draggable endpoints and a separate 44px whole-range grip. Translation preserves width. Escape/cancellation discards previews; one Undo restores a completed gesture. Keyboard and left-handed directions are covered.
- Optional recall exercises cover note names, named intervals and ordered melody pitches. Hide hints removes visual and accessible answers; feedback and reference audio remain available. Session results never enter the saved project. Melody recall checks exact pitch, skips rests and explicitly rejects unsupported chord/unreachable patterns.
- 101 automated tests passed, including interval targets in all 12 keys, octave-aware melody judging, exact physical membership and bounded range movement. Syntax and production build passed. [Candidate browser regression](https://github.com/generalgroovy/tonedef/actions/runs/37536858809), [main browser regression](https://github.com/generalgroovy/tonedef/actions/runs/37537218932), and [verification/Pages publication](https://github.com/generalgroovy/tonedef/actions/runs/37537218897) succeeded.
- Browser coverage includes 21 primary configurations: two new desktop/touch gesture workflows, four learner workflows, and 15 Studio/Arrange layouts from 320 to 2560px. Checks include wrong/correct answers, hidden-hint restoration, keyboard activation, exact melody register, unchanged project data, value preview/commit/Undo/Escape, whole random/fret-window movement, crossing prevention, native touch cancellation, left-handed movement and persistence. Existing generation, audio, expressive gestures, imports, exports, locks, layout and 12-string regression also passed.
- All 26 public runtime files and the build manifest matched committed source over certificate-validated HTTPS. Runtime SHA-256: `42d1b6e68598fcc1c9a2f767d22ccea1510608247acb537fad3a1be429dc32ae`.
- Live browser smoke confirmed the new challenge, hidden/restored hints, speed 92 → 93 → Undo to 92, Play/Stop and current-chord highlighting. The existing five-step pattern was retained. No browser warnings or errors were recorded. Desktop and narrow layouts were visually inspected.

[Browser report](evidence/visual-practice-layout.json) · [Public byte receipt](evidence/visual-practice-public-runtime.json) · [Live screenshot](evidence/visual-practice-live.jpg)

This release publishes the canonical GitHub Pages app. The portfolio's separately pinned copy was not repackaged or deployed: its working copy had unrelated pending changes. A future portfolio update can package this exact reviewed revision using that project's documented single-project packager. Software and emulated-touch checks do not establish physical touch-device acceptance, subjective listening quality or learning outcomes. Documentation-only commits may follow the application revision without rebuilding the runtime.

## Historical release: 1.9.0, verified 2026-10-04

The simplified learning and practice interface is live at
[ToneDef](https://generalgroovy.github.io/tonedef/) and in the
[portfolio app](https://generalgroovy.web.app/play/tonedef/) from application
revision `2d4733d96c1ef74d44c722d4ef9f225914f0d211`.

- Learn shows the choices relevant to Notes, Steps, Scales or Modes. Modes names the notes that change from the same-root major scale. Hear scale previews the displayed pitches independently of the saved pattern; Play pattern follows the saved cards.
- Practice shows random bounds beside each enabled Random choice and disables the corresponding fixed value. String buttons remain an editable selection pool. Notes-per-string groups support 1–16. Chord patterns hide irrelevant grouping controls and offer an explicit, undoable correction for conflicting saved grouping rules.
- Generation errors remain beside New pattern until the settings change or generation is retried. Keep step uses plain language. Previewing notes works in Learn/Practice even when Studio's Hear clicks preference is off; an explicitly muted project offers Turn sound on.
- All displayed string numbers use the usual guitar convention: high E is string 1 and low E is string 6. Physical string IDs, stored tuning, range associations and generation order are preserved.
- The three main areas fit at 1280 × 720 and 1366 × 768. Extra choices scroll within the left area; long patterns scroll within the pattern area. Phones stack the areas. The layout does not promise every advanced control or pattern card is simultaneously visible.
- All 96 automated tests, syntax checks and the production build passed. [Candidate browser regression](https://github.com/generalgroovy/tonedef/actions/runs/37198859860), [main browser regression](https://github.com/generalgroovy/tonedef/actions/runs/37199012973), and [verification/Pages publication](https://github.com/generalgroovy/tonedef/actions/runs/37199012945) passed.
- Browser regression covers four fresh learner contexts (1366 × 768, 1280 × 720, 390 × 844 and 320 × 800; touch emulation for the latter two) and 15 Studio/Arrange viewport configurations. It checks lesson cancellation, keyboard and assistive activation, mode contrast, fixed/random choices, grouping correction and Undo, durable failure recovery, saved preferences, instrument protection and the existing full editor workflows.
- All 23 runtime files plus `build.json` matched the clean committed build over certificate-validated HTTPS. Runtime SHA-256: `e505ead14d14259086f295e077c30fb5984761b181ac993c77e0ee527521aa77`.
- The portfolio passed 648 site checks and 501 embed checks. Target-scoped Firebase publication completed, then all 152 public files, 20 former German routes and 20 retired-project redirects passed live checks. Other projects' records and embedded snapshots were preserved.
- Live browser checks confirmed Hear scale/Stop scale, topic navigation, conventional numbering and the three-area 1280 × 720 layout with the existing four-chord pattern intact. No browser warnings/errors were recorded. Local UI checks also confirmed the muted-state recovery action and its single-step Undo.

[Browser report](evidence/clarity-layout.json) ·
[Public byte receipt](evidence/clarity-public-runtime.json) ·
[Live screenshot](evidence/clarity-live.png)

These checks establish software behavior and rendered layout, not learning
effectiveness with young children, human listening quality or physical touch
hardware acceptance. Documentation-only commits may follow the application
revision; `build.json` identifies the deployed runtime.

## Historical release: 1.8.0, verified 2026-10-04

Learn and configurable Practice are live at
[ToneDef](https://generalgroovy.github.io/tonedef/) and in the
[portfolio app](https://generalgroovy.web.app/play/tonedef/) from application
revision `e02e9178288364f0deab6d80503bbc08c4e191a1`.

- Learn provides Notes, Steps, Scales and Modes, short prompts, audible pitch previews and matching fretboard highlights. Definitions stay under Info; the simple fretboard does not edit saved music.
- Practice exposes fixed or explicitly randomized key, scale, count, string pool and notes-per-string groups. More choices contains recipes, sequences, rhythms, per-string ranges and bounded randomization. Successful New pattern advances the seed; failure preserves the project; locks and Undo remain exact.
- Learn/Practice keep choices, neck and pattern together at laptop sizes; mobile stacks them. Chord cards summarize note counts. Studio retains the full editor and directional comparator; Arrange retains custom layouts. Large contents scroll within their areas.
- The latest 1.7 release was merged before publication, retaining comparator, narrow-header and sounding-reference fixes. Existing projects and custom layouts are preserved.
- 84 automated tests, syntax checks and the production build passed locally and in CI.
- [Candidate browser regression](https://github.com/generalgroovy/tonedef/actions/runs/37197002000), [main browser regression](https://github.com/generalgroovy/tonedef/actions/runs/37197084339), and [verification/Pages publication](https://github.com/generalgroovy/tonedef/actions/runs/37197084287) succeeded.
- Browser coverage includes three fresh Learn/Practice contexts (1366 × 768, 390 × 844 and 320 × 800, with touch emulation on the latter two) and 15 Studio/Arrange viewport configurations. Checks include all seven modes, previews, randomization, grouping, locks, Undo, instrument protection, persistence, 44px primary targets, focus, overflow, editing, expression, playback references, comparison, per-string ranges and the complete settings inventory.
- All 23 runtime files plus `build.json` matched the clean committed build over certificate-validated HTTPS. Runtime SHA-256: `1d6f994c44e8397bbc1f5201973796b5531c77b23cd65be3afeec8c3b358d869`.
- The portfolio passed 648 site checks and 500 embed checks. After target-scoped publication, all 152 public files, 20 former German routes and 20 retired-project redirects passed live checks. Other project records and embedded snapshots were preserved.
- Live browser navigation, pitch preview and Play/Stop passed with existing saved music intact. The final portfolio view shows all three main areas at 1366 × 768, including compact cards for an older chord pattern, without console warnings or errors.

[Browser report](evidence/learning-layout.json) ·
[Public byte receipt](evidence/learning-public-runtime.json) ·
[Live screenshot](evidence/learning-live.png)

An earlier range-drag test attempted to gesture outside the viewport; it now
centers the handle before measuring and dragging. The final passing runs above
also include the later chord-card simplification. Browser cache propagation can
temporarily retain an earlier rendering in an already-open tab; the byte audit
and final portfolio rendering were independently verified. These checks do not
establish learning effectiveness with a five-year-old, human listening quality,
or physical touch-device acceptance. Documentation-only commits may follow the
application revision; `build.json` identifies the deployed runtime.

## Historical release: 1.7.0, verified 2026-10-02

The [focused studio](MINIMAL-STUDIO.md) is live at
[ToneDef](https://generalgroovy.github.io/tonedef/) from application revision
`8659f4ab0ee167a0e0b51c7fbfd2589f65013e89`.

- [Verification and Pages deployment](https://github.com/generalgroovy/tonedef/actions/runs/36996993520): succeeded.
- [Browser regression on main](https://github.com/generalgroovy/tonedef/actions/runs/36996993405): succeeded. The same candidate passed [before publication](https://github.com/generalgroovy/tonedef/actions/runs/36996750083).
- 49 automated theory, model, generation, audio, expression, layout and interval test groups passed. Syntax checks and the static build passed locally and in CI.
- All 13 viewport configurations, 320–2560px, passed, including all four contextual sections. Desktop and touch-emulated workflows passed edit/undo, expression keyboard preview, comparison/swap/focus, tooltip access, playback/Stop/reference restoration, project save/import recovery/export, range numeric/keyboard/drag/cancel/persistence, contour generation, custom layout persistence and 12-string/36-fret cases.
- The browser inventory confirms exactly one control and one randomization flag for every schema setting, including conditional and per-string settings. There are no duplicate DOM IDs or pairwise interval tables.
- Compared with published 1.5 revision `3de8f1d`, default page height changed from 1799 to 1000px at 1440×1000 (44% shorter) and 3415 to 1149px at 390×844 (66% shorter). Details are now opened explicitly; the measurements do not compare all sections expanded simultaneously.
- All 20 public runtime files matched committed source byte-for-byte over certificate-validated HTTPS. Runtime SHA-256: `adc3a4c770f3419e9a697bf8f5f35d7ea4b4c0873c67f1e7eac8c8a17d68751b`.
- Live browser smoke passed all four sections, signed interval reversal, the single Play/Stop control, sounding-chord highlighting, restoration of the existing six-note selection, and Projects access. No browser warnings/errors were recorded. The existing saved public project was used without editing its music.

[Layout measurements](evidence/minimal-studio-layout.json) ·
[Public byte receipt](evidence/minimal-studio-public-runtime.json) ·
[Live screenshot](evidence/minimal-studio-live.jpg)

Initial candidate checks found a narrow header overflow and a test tapping a
musical action instead of a help trigger. Both were corrected before promotion;
the passing runs above are the final evidence. Human listening, physical touch
hardware and an independent usability study are not established by these checks.

## Historical baseline: 1.4.0, verified 2026-09-27

The guitar consolidation release is published at [ToneDef](https://generalgroovy.github.io/tonedef/) from application revision `ccb227c55b80bc0dab72a250dd7eb20c1ee1bc09`.

- [Verification and Pages deployment](https://github.com/generalgroovy/tonedef/actions/runs/36327032230): succeeded.
- [Browser regression](https://github.com/generalgroovy/tonedef/actions/runs/36327032190): succeeded.
- 44 automated test groups and 13 browser viewport configurations passed locally.
- All 17 public runtime files matched the tested local build over ordinary HTTPS with certificate validation. Runtime SHA-256: `5499617943f5e88883558f9903a446b5f6a113c3166be7f96255039ce52fbec7`.
- Live hosted smoke passed descending contour generation through the real worker, active editor mode, direct editing/Undo, Play/Stop and Markdown practice-card download. No browser/network errors occurred.

[Public byte receipt](evidence/consolidation-public-runtime.json) · [Live interaction receipt](evidence/consolidation-live.json)

These are dated release results. Later documentation commits may be newer than the application revision recorded here. The deployed `build.json` identifies the hosted revision. Human listening, physical touch hardware and musician acceptance are not established by automated checks.

## Publish a candidate

1. Confirm this checkout's origin is `generalgroovy/tonedef`, inspect local changes, and fetch the current `main`. Preserve unrelated work.
2. Run `npm ci`, `npm run check`, `npm test` and `npm run build` using Node 22 or newer (CI uses Node 24).
3. Run the browser regression against the build, using isolated Playwright/Chromium tooling. Exercise any changed controls and review screenshots.
4. Review the diff and promote through a normal fast-forward or merge to `main`. Publishing requires authorization; tests alone do not authorize a push.
5. Inspect the application, Chromium and portability jobs and the main-only Pages deployment. The [release workflow](../.github/workflows/pages.yml) calls the [browser workflow](../.github/workflows/layout.yml). A green candidate confirms the build and tests. Verify the public release independently.
6. Fetch the public `build.json`; match its source revision, version and content hash to the intended build. Compare runtime files and exercise the public app.
7. Record the verified revision, workflow links and evidence. Distinguish failed, pending, local and live checks.

This repository already exists and Pages uses GitHub Actions. Routine releases do not create a new repository or change account settings.

## Build identity and local preview

The build copies an explicit list of HTML, CSS, favicon and JavaScript files, then writes `.nojekyll` and `build.json`. The manifest records the package version, source revision and SHA-256 over sorted runtime paths, a NUL separator and each file's bytes. A dirty runtime, package or build script yields `local-uncommitted`. Documentation changes can advance the revision while preserving the runtime hash.

Serve the built output with `npm run preview` at `http://127.0.0.1:4173/tonedef/`. Preserve LF line endings when comparing Windows and CI builds. Rebuild from committed bytes if hashes differ. Localhost, GitHub Pages and other hosted origins have separate browser saves; use project JSON for transfers.

## Recovery and rollback

Export important project JSON before testing migrations. Revert a faulty application change with a normal commit, run the same checks and publish through the same workflow. Verify the public manifest and controls again. Keep the previous successful release evidence; do not force-push or delete repository history.

[Earlier deployment records](DEPLOYMENT-HISTORY.md) retain the original 1.0/1.1/1.3 results and their historical limitations. Use this page for the current release process.
