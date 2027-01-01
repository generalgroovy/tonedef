import { stringsOf, stringNumber } from './model.js';
import { spellPitch, pretty } from './theory.js';
import { recallTargets, RECALL_INTERVALS, judgeRecall, newRound, recordAttempt, advanceRound } from './recall-round.js';
import { exercises, makeReviewSet, questionStore, savedQuestions } from './review-sets.js';
import { esc } from './ui.js';

export { recallTargets, RECALL_INTERVALS, judgeRecall };

const name = (midi, settings, octave = false) => {
  const pitch = pretty(spellPitch(midi, settings));
  return octave ? pitch : pitch.replace(/-?\d+$/, '');
};
export function createRecall({ project, passage, audition, beforeListen, stopAudition, openModal }) {
  let kind = 'notes', stringId = '', hidden = false, signature = '';
  let round = null, complete = false, feedback = '', hint = null;
  let savedSet = null, saving = false, savedMessage = '', saveError = false;
  const active = () => !!round && !complete;
  const current = () => round.targets[round.index];
  const settings = () => project().settings;
  const spelling = () => savedSet?.key ?? settings();
  const firstTry = () => round.solved - round.missed.length;
  const selectedString = () => kind === 'melody' ? '' : stringId;
  const strings = () => stringsOf(settings()).filter(string => string.enabled);
  const number = id => stringNumber(settings(), id);
  const byId = id => document.getElementById(id);

  function context() {
    const s = settings(), range = passage();
    return JSON.stringify([kind, selectedString(), s.tonic, s.keyMask, s.capo, s.fretMin, s.fretMax,
      stringsOf(s), !!range, kind === 'melody' && [range, project().events.map(e => e.notes.map(n => [n.stringId, n.fret]))]]);
  }
  function reset() {
    if (round) stopAudition();
    round = hint = null;
    complete = false;
    feedback = '';
    savedSet = null;
    saving = saveError = false;
    savedMessage = '';
    signature = context();
  }
  function start(review) {
    const missed = review ? round.missed : null;
    const previousSet = review ? savedSet : null;
    reset();
    const { targets, reason } = missed ? { targets: missed } :
      recallTargets(project(), kind, { stringId: selectedString(), range: passage() });
    if (!targets.length) { feedback = reason; return; }
    if (kind === 'ear' && settings().volume === 0) {
      feedback = 'Sound is muted. Turn sound on above the neck, then start again.';
      return;
    }
    if (kind !== 'melody') {
      for (let i = targets.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [targets[i], targets[j]] = [targets[j], targets[i]];
      }
    }
    beforeListen();
    savedSet = previousSet;
    round = newRound(targets, review);
    if (kind === 'ear') {
      hidden = true;
      audition(current().midi);
    }
  }
  function startSaved(entry, review) {
    reset();
    beforeListen();
    kind = entry.kind;
    stringId = review.stringId;
    savedSet = entry;
    signature = context();
    round = newRound(review.targets, true);
    if (kind === 'ear') {
      hidden = true;
      audition(current().midi);
    }
    update('stage');
  }
  async function saveProgress() {
    if (!complete || saving) return;
    const original = round, prior = savedSet;
    const remaining = round.missed.length;
    if (!prior && !remaining) return;
    if (prior && prior.questions.length <= remaining) return;
    saving = true;
    saveError = false;
    savedMessage = 'Saving…';
    const button = byId('recall-save');
    button.disabled = true;
    byId('recall-saved-status').textContent = savedMessage;
    try {
      const source = prior ? { ...settings(), ...prior.key } : settings();
      const missed = remaining ? makeReviewSet(kind, selectedString(), source, round.missed) : null;
      const result = await questionStore.saveUnique(missed, prior?.id);
      if (round !== original) return;
      savedSet = result.entry;
      savedMessage = prior
        ? remaining ? 'Only the tricky questions are still saved.' : 'All done. This set was removed from Saved questions.'
        : result.duplicate ? 'Already in Saved questions.' : 'Saved in this browser. Come back to Saved questions any time.';
    } catch (error) {
      if (round !== original) return;
      saveError = true;
      savedMessage = error.name === 'Error' ? error.message : 'Storage is full or unavailable. You can still review these questions now.';
    }
    saving = false;
    update('stage');
  }
  function prompt() {
    const target = current(), s = spelling();
    if (kind === 'melody') return `Recall note ${round.index + 1} of ${round.targets.length} · step ${target.step}`;
    if (kind === 'ear') return 'Match the sound · any octave';
    if (kind === 'intervals') {
      const steps = target.interval === 1 ? '1 half step' : target.interval + ' half steps';
      return `Find ${RECALL_INTERVALS[target.interval]} above ${name(60 + s.tonic, s)} · ${steps}`;
    }
    return `Find ${name(target.midi, s)} · any octave`;
  }
  function instructions() {
    if (savedSet) return kind === 'melody'
      ? 'Saved melody. Match each exact pitch. Step numbers refer to the original pattern.'
      : 'Saved questions use the original key on your current fretboard.';
    if (kind === 'melody') {
      const range = passage();
      const scope = range && (range.min !== 1 || range.max !== project().events.length)
        ? `Steps ${range.min}–${range.max}` : 'Whole pattern';
      return scope + '. Match the exact pitch on any enabled string. Rests are skipped.';
    }
    if (kind === 'ear') return 'Listen, then find the scale note on the neck. Replay the sound as often as you like.';
    if (kind === 'intervals') return 'Count from your home note. A matching note in any octave counts.';
    return 'Find each scale note on the neck. Hide hints to test your memory.';
  }

  // The settings stay in the lesson. The live question stays beside the neck,
  // so touch players can hear, answer and advance without scrolling between panels.
  function options() {
    return `<div class="recall-options">
      <label>Exercise<select id="recall-kind">${Object.entries(exercises).map(([id, label]) =>
        `<option value="${id}" ${kind === id ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      ${kind === 'melody' ? '' : `<label>String<select id="recall-string"><option value="">All enabled</option>${
        strings().reverse().map(string => `<option value="${string.id}" ${stringId === string.id ? 'selected' : ''}>String ${number(string.id)}${active() && hidden ? '' : ' · ' + name(string.open + settings().capo, settings(), true)}</option>`).join('')
      }</select></label>`}
      <label class="recall-hide"><input id="recall-hidden" type="checkbox" ${hidden ? 'checked' : ''}>Hide hints</label>
    </div>
    <p class="recall-instruction">${instructions()}</p>
    ${round ? '<button id="recall-return" data-recall-action="return">Go to challenge ↓</button>' :
      `<p id="recall-feedback" class="recall-feedback" role="status">${feedback}</p>
       <div class="recall-menu">
         <button id="recall-start" data-recall-action="start">Start challenge</button>
         <button id="recall-saved" data-recall-action="saved">Saved questions</button>
       </div>`}`;
  }
  function stageMarkup() {
    if (complete) {
      const misses = round.missed.length;
      const solved = savedSet ? savedSet.questions.length - misses : 0;
      const save = solved ? `Remove ${solved} solved` : !savedSet && misses ? 'Save missed' : '';
      return `<div><p class="recall-prompt">${round.review ? 'Review' : 'Round'} complete · ${firstTry()} / ${round.solved} first try</p>
        <p class="recall-result">${solved ? 'Remove first-try answers from Saved questions when you are ready.' : misses ? 'Repeat the notes you missed or asked to see.' : 'All correct on the first try. Try another string or key.'}</p>
        <p id="recall-saved-status" class="recall-saved-status" role="${saveError ? 'alert' : 'status'}">${esc(savedMessage)}</p></div>
        <div class="recall-actions">
          ${misses ? `<button class="primary" id="recall-review" data-recall-action="review">Review missed (${misses})</button>` : ''}
          ${save ? `<button id="recall-save" data-recall-action="save" ${saving ? 'disabled' : ''}>${save}</button>` : ''}
          <button id="recall-start" data-recall-action="start">${savedSet ? 'New challenge' : 'Try again'}</button>
          <button id="recall-stop" data-recall-action="stop">Done</button>
        </div>`;
    }
    const progress = `${savedSet ? 'Saved · ' : round.review ? 'Review · ' : ''}${round.index + 1} / ${round.targets.length}`;
    const scope = selectedString() ? 'String ' + number(stringId) : kind === 'melody' ? 'Exact pitch' : 'Any enabled string';
    return `<div class="recall-question">
      <small class="recall-score">${progress} · ${scope} · <span></span></small>
      <p class="recall-prompt" id="recall-prompt">${prompt()}</p>
      <p id="recall-feedback" class="recall-feedback" role="status" aria-atomic="true"></p></div>
      <div class="recall-actions">
        <button id="recall-hear" data-recall-action="hear" aria-describedby="recall-prompt">Hear target</button>
        <button id="recall-hint" data-recall-action="hint">Show me</button>
        <button class="primary" id="recall-next" data-recall-action="next">${round.index === round.targets.length - 1 ? 'Finish round' : 'Next →'}</button>
        <button id="recall-stop" data-recall-action="stop">End</button>
      </div>`;
  }

  function paintAnswer() {
    const stage = byId('recall-stage');
    byId('recall-feedback').textContent = feedback;
    byId('recall-next').disabled = !round.correct;
    byId('recall-hint').disabled = round.correct;
    stage.querySelector('.recall-score span').textContent = `${round.solved} solved · ${firstTry()} first try`;
    stage.dataset.result = round.correct ? 'correct' : hint ? 'hint' : feedback ? 'retry' : '';
    document.querySelectorAll('.recall-answer').forEach(button => button.classList.remove('recall-answer'));
    if (hint) {
      const button = document.querySelector(`[data-pos="${hint.stringId}:${hint.fret}"]`);
      button?.classList.add('recall-answer');
    }
  }
  function mount(enabled) {
    const details = byId('recall');
    if (!enabled || !details?.open) {
      if (round) reset();
    }
    const mask = active() && hidden;
    document.body.classList.toggle('recalling-hidden', mask);
    for (const node of document.querySelectorAll('.fret')) {
      if (mask) {
        node.dataset.recallLabel ||= node.getAttribute('aria-label');
        node.setAttribute('aria-label', node.dataset.recallLabel.match(/string \d+, fret \d+/)?.[0] ?? 'Fret position');
        node.setAttribute('aria-pressed', 'false');
      } else if (node.dataset.recallLabel) {
        node.setAttribute('aria-label', node.dataset.recallLabel);
        node.setAttribute('aria-pressed', String(node.classList.contains('selected')));
        delete node.dataset.recallLabel;
      }
    }
    for (const node of document.querySelectorAll('.learning-strip,.learning-feedback,.learning-chord,.note-state-legend,.simple-panel .timeline,.simple-pattern-actions,#pattern-info,#step-guide'))
      node.hidden = mask;
    let message = byId('recall-pattern-hidden');
    if (!message && mask) {
      message = document.createElement('p');
      message.id = 'recall-pattern-hidden';
      message.className = 'recall-instruction';
      message.textContent = 'Pattern hidden for this challenge. Turn off Hide hints to see it again.';
      document.querySelector('.simple-panel .timeline-panel')?.append(message);
    }
    if (message) message.hidden = !mask;
    document.querySelectorAll('.recall-answer').forEach(button => button.classList.remove('recall-answer'));
    let stage = byId('recall-stage');
    if (!round) { stage?.remove(); return; }
    if (!stage) {
      stage = document.createElement('section');
      stage.id = 'recall-stage';
      stage.setAttribute('aria-label', 'Fretboard challenge');
      document.querySelector('.board-scroll').before(stage);
    }
    stage.innerHTML = stageMarkup();
    if (active()) paintAnswer();
  }
  function showStage() {
    const stage = byId('recall-stage');
    if (!stage) return;
    const target = complete ? byId('recall-review') ?? byId('recall-save') ?? byId('recall-start') : byId('recall-hear');
    target.focus({ preventScroll: true });
    if (matchMedia('(max-width: 1099px), (max-height: 699px)').matches) {
      const top = document.querySelector('.topbar').getBoundingClientRect().bottom + 8;
      window.scrollBy({ top: stage.getBoundingClientRect().top - top, behavior: 'instant' });
    } else {
      byId('simple-fretboard').scrollTop = 0;
    }
  }
  function update(focus) {
    const body = byId('recall-body');
    if (!body) return;
    byId('recall').querySelector('summary').textContent = 'Challenge yourself' + (active() ? ' · in progress' : '');
    body.innerHTML = options();
    mount(true);
    if (focus === 'stage' && round) showStage();
    else if (focus) (byId(focus) ?? byId('recall-start'))?.focus({ preventScroll: false });
  }
  function reveal() {
    beforeListen();
    round = recordAttempt(round, false);
    hint = current().positions.reduce((best, pos) => pos.fret < best.fret ? pos : best);
    feedback = `Try ${name(hint.midi, spelling(), true)} on string ${number(hint.stringId)}, fret ${hint.fret}.`;
    paintAnswer();
    const button = document.querySelector('.recall-answer');
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function answer(midi, id) {
    if (!active() || round.correct || !byId('recall')?.open) return;
    const eligible = strings().some(string => string.id === id) && (!selectedString() || stringId === id);
    if (!eligible) {
      round = recordAttempt(round, false);
      feedback = selectedString() ? `Use string ${number(stringId)} for this round. Try again.` : 'Try again on an enabled string.';
    } else {
      round = recordAttempt(round, judgeRecall(current(), midi));
      const played = name(midi, spelling(), true);
      feedback = round.correct ? `Yes · ${played} on string ${number(id)}.` : `You played ${played}. Try again.`;
      if (round.correct) hint = null;
    }
    paintAnswer();
  }

  document.addEventListener('toggle', e => {
    if (e.target.id !== 'recall' || !e.target.isConnected || e.target.open) return;
    reset();
    update();
  }, true);
  document.addEventListener('change', e => {
    const { id, checked, value } = e.target;
    if (id === 'recall-hidden') { hidden = checked; update(id); return; }
    if (id === 'recall-kind') kind = value;
    else if (id === 'recall-string') stringId = value;
    else return;
    reset();
    update(id);
  });
  document.addEventListener('click', e => {
    const action = e.target.closest?.('[data-recall-action]')?.dataset.recallAction;
    if (!action) return;
    if (action === 'saved') return savedQuestions(openModal, settings, startSaved);
    if (action === 'save') return saveProgress();
    if (action === 'return') return showStage();
    if (action === 'stop') { reset(); update('recall-start'); return; }
    if (action === 'start' || action === 'review') {
      start(action === 'review');
      update('stage');
    } else if (active()) {
      if (action === 'hear') { beforeListen(); audition(current().midi); }
      if (action === 'hint' && !round.correct) reveal();
      if (action === 'next' && round.correct) {
        complete = round.solved === round.targets.length;
        round = advanceRound(round);
        hint = null;
        feedback = '';
        if (!complete && kind === 'ear') { beforeListen(); audition(current().midi); }
        update('stage');
      }
    }
  });
  return {
    active, mount, answer,
    view: () => {
      if (stringId && !strings().some(string => string.id === stringId)) stringId = '';
      if (signature !== context()) reset();
      return `<details id="recall" class="recall"><summary>Challenge yourself${active() ? ' · in progress' : ''}</summary><div id="recall-body">${options()}</div></details>`;
    },
  };
}
