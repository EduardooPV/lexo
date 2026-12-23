import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { el, flush, mountPopup } from '../helpers/mount.js';

let recognition;

class FakeRecognition {
  constructor() {
    recognition = this;
    this.start = vi.fn();
    this.stop = vi.fn();
    this.abort = vi.fn();
  }
}

beforeEach(() => { window.SpeechRecognition = FakeRecognition; });
afterEach(() => { delete window.SpeechRecognition; });

it('hides the microphone when the webview has no speech recognition', async () => {
  delete window.SpeechRecognition;
  await mountPopup();
  expect(el('btnMic').hidden).toBe(true);
});

it('listens in the language being translated from, then translates what it heard', async () => {
  const mock = await mountPopup();
  el('btnMic').click();
  expect(recognition.lang).toBe('pt-BR');
  expect(el('btnMic').classList.contains('is-active')).toBe(true);

  recognition.onresult({ results: [[{ transcript: 'bom dia' }]] });
  await flush();
  expect(el('btnMic').classList.contains('is-active')).toBe(false);
  expect(mock.callsFor('translate')[0].args.text).toBe('bom dia');

  el('targetSelect').value = 'PT-BR';
  el('targetSelect').dispatchEvent(new Event('change'));
  el('btnMic').click();
  expect(recognition.lang).toBe('en-US');
  await flush();
});

it('stops on a second click and explains a failure', async () => {
  await mountPopup();
  el('btnMic').click();
  el('btnMic').click();
  expect(recognition.start).toHaveBeenCalledTimes(1);
  expect(recognition.abort).toHaveBeenCalled();
  expect(el('btnMic').classList.contains('is-active')).toBe(false);

  recognition.onerror({ error: 'not-allowed' });
  expect(el('status').textContent).toContain('Voice input unavailable (not-allowed).');
  await flush();
});
