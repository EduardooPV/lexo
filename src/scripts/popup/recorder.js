import { el } from './dom.js';

export const RECORDERS = ['hotkey', 'selectionHotkey', 'ocrHotkey'];

const NAMED_KEYS = {
  Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete',
  Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right'
};

let recording = null;

export function isRecording() {
  return Boolean(recording);
}

function keyFromEvent(event) {
  const code = event.code || '';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (/^F\d{1,2}$/.test(code)) return code;
  return NAMED_KEYS[code] || null;
}

function stopRecording() {
  if (!recording) return;
  recording.classList.remove('is-recording');
  recording.textContent = recording.dataset.value;
  recording = null;
  document.removeEventListener('keydown', onRecordKey, true);
}

function onRecordKey(event) {
  event.preventDefault();
  event.stopPropagation();

  if (event.key === 'Escape') {
    stopRecording();
    return;
  }

  const key = keyFromEvent(event);
  if (!key) return;

  const parts = [];
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  if (event.metaKey) parts.push('Super');

  if (!parts.length && !/^F\d{1,2}$/.test(key)) {
    recording.textContent = 'Add Ctrl, Alt or Shift…';
    return;
  }

  parts.push(key);
  const target = recording;
  target.dataset.value = parts.join('+');
  stopRecording();
}

export function startRecording(button) {
  if (recording === button) {
    stopRecording();
    return;
  }
  stopRecording();
  recording = button;
  button.classList.add('is-recording');
  button.textContent = 'Press a combination…';
  document.addEventListener('keydown', onRecordKey, true);
}

export function setRecorder(id, value) {
  const button = el(id);
  button.dataset.value = value;
  button.textContent = value;
}
