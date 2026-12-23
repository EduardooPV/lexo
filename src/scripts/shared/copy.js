import { setClipboard } from './api.js';
import { setIcon } from './icons.js';

export async function copyWithFeedback(button, text) {
  if (!text) return;
  try {
    await setClipboard(text);
  } catch (_) {
    try { await navigator.clipboard.writeText(text); } catch (_) {}
  }
  button.classList.add('is-success');
  setIcon(button, 'check');
  clearTimeout(button._timer);
  button._timer = setTimeout(() => {
    button.classList.remove('is-success');
    setIcon(button, 'copy');
  }, 900);
}
