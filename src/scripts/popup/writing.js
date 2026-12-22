import * as api from '../shared/api.js';
import { el, status } from './dom.js';
import { state } from './state.js';
import { fail, fitWindow } from './views.js';

let latestReview = 0;
let corrected = '';

export const correctedText = () => corrected;

// Also discards a check still in flight: its text is no longer on screen.
export function clearWriting() {
  latestReview += 1;
  corrected = '';
  el('writingCard').hidden = true;
  el('writingError').hidden = true;
  el('writingOffer').hidden = true;
  fitWindow();
}

function tag(name, text) {
  const node = document.createElement(name);
  node.textContent = text;
  return node;
}

function render(check) {
  const sentence = [];
  let cursor = 0;
  for (const { at, replacement } of check.issues) {
    sentence.push(check.corrected.slice(cursor, at), tag('mark', replacement));
    cursor = at + replacement.length;
  }
  sentence.push(check.corrected.slice(cursor));
  el('writingCorrected').replaceChildren(...sentence);

  el('writingIssues').replaceChildren(...check.issues.map(({ original, replacement, message }) => {
    const item = document.createElement('li');
    item.append(tag('del', original), ' → ', tag('ins', replacement), ` · ${message}`);
    return item;
  }));
}

export async function reviewWriting(text, source) {
  clearWriting();
  if (state.settings.checkWriting === null) {
    el('writingOffer').hidden = false;
    fitWindow();
    return;
  }
  if (!state.settings.checkWriting) return;

  const review = latestReview;
  try {
    const check = await api.checkWriting(text, source);
    if (review !== latestReview || !check.issues.length) return;
    corrected = check.corrected;
    render(check);
    el('writingCard').hidden = false;
  } catch (_) {
    if (review !== latestReview) return;
    el('writingError').hidden = false;
  }
  fitWindow();
}

export async function answerWritingOffer(enabled) {
  try {
    await api.setCheckWriting(enabled);
  } catch (error) {
    fail(status, 'Error saving: ' + api.describeError(error));
    return;
  }
  state.settings.checkWriting = enabled;
  el('checkWriting').checked = enabled;
  clearWriting();
  if (enabled && state.lastResult) {
    reviewWriting(state.lastResult.sourceText, state.lastResult.detectedSource);
  }
}
