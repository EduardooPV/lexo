import * as api from '../shared/api.js';
import { copyWithFeedback } from '../shared/copy.js';
import { hydrate, setIcon, setLabel } from '../shared/icons.js';
import { languageName } from '../shared/languages.js';
import { detectedSpeechLanguage, guessSpokenLanguage, isSpeechAvailable, loadVoices, speak } from '../shared/speech.js';
import { DEFAULT_APPEARANCE, applyAppearance } from '../shared/theme.js';
import { dirBadge, el, out, outputCard, src, status, VIEWS } from './dom.js';
import { DEFAULT_SETTINGS, state } from './state.js';
import { fail, fitWindow, growInput, showView } from './views.js';
import { cycleDirection, resetLongTextConfirmation, selectTarget, translate, updateBadge } from './translate.js';
import { exportHistory, focusHistoryAction, renderHistory } from './history.js';
import { applyLanguageSettings, buildLanguageSelects, loadSettings, refreshUsage, saveAll } from './settings.js';
import { RECORDERS, isRecording, setRecorder, startRecording } from './recorder.js';
import {
  appearanceToControls,
  buildThemeSelect,
  previewAppearance
} from './appearance.js';
import { connectDeepl, skipWelcome } from './welcome.js';
import {
  dismissUpdateBanner,
  installUpdate,
  showUpdateBanner,
  syncUpdateBanner
} from './updater.js';
import { wireVoiceInput } from './voice.js';
import { answerWritingOffer, clearWriting, correctedText } from './writing.js';
import { setZoom, zoomFromKey } from './zoom.js';

hydrate();
buildLanguageSelects();

el('btnTranslate').addEventListener('click', () => translate(true));
el('targetSelect').addEventListener('change', (event) => selectTarget(event.target.value));
dirBadge.addEventListener('click', cycleDirection);

src.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    translate();
  }
});

src.addEventListener('input', () => {
  resetLongTextConfirmation();
  clearWriting();
  growInput();
  if (state.lastResult && src.value.trim() !== state.lastResult.sourceText) {
    state.lastResult = null;
    updateBadge();
  }
});

el('btnCopy').addEventListener('click', (event) => copyWithFeedback(event.currentTarget, out.textContent));

el('btnUseCorrection').addEventListener('click', () => {
  src.value = correctedText();
  growInput();
  src.focus({ preventScroll: true });
  translate();
});
el('btnEnableWriting').addEventListener('click', () => answerWritingOffer(true));
el('btnDeclineWriting').addEventListener('click', () => answerWritingOffer(false));

el('btnOcr').addEventListener('click', async () => {
  await api.hidePopup().catch(() => {});
  api.startRegionCapture().catch(() => {});
});

if (isSpeechAvailable()) {
  loadVoices();
  window.speechSynthesis.addEventListener('voiceschanged', loadVoices);

  el('btnSpeakSrc').addEventListener('click', () => {
    const { primaryLang, secondaryLang } = state.settings;
    const detected = state.lastResult?.detectedSource;
    const language = detected ? detectedSpeechLanguage(detected, primaryLang, secondaryLang)
      : guessSpokenLanguage(src.value, primaryLang, secondaryLang);
    speak(src.value.trim(), language);
  });
  el('btnSpeakOut').addEventListener('click', () => {
    speak(out.textContent.trim(), state.lastResult?.target || state.settings.secondaryLang);
  });
} else {
  el('btnSpeakSrc').hidden = true;
  el('btnSpeakOut').hidden = true;
}

wireVoiceInput();

el('historySearch').addEventListener('input', renderHistory);

el('historyList').addEventListener('click', async (event) => {
  const item = event.target.closest('.history-item');
  if (!item) return;
  const id = item.dataset.id;
  const entry = state.historyEntries.find((candidate) => candidate.id === id);
  if (!entry) return;

  const action = event.target.closest('[data-action]')?.dataset.action;

  if (action === 'pin') {
    state.historyEntries = await api.toggleHistoryPin(id);
    renderHistory();
    focusHistoryAction(id, action);
    return;
  }
  if (action === 'delete') {
    const neighbour = item.nextElementSibling || item.previousElementSibling;
    state.historyEntries = await api.deleteHistoryEntry(id);
    renderHistory();
    focusHistoryAction(neighbour?.dataset.id, action);
    return;
  }
  if (action === 'copy') {
    await copyWithFeedback(event.target.closest('button'), entry.translated);
    return;
  }

  src.value = entry.source;
  resetLongTextConfirmation();
  clearWriting();
  out.textContent = entry.translated;
  state.lastResult = {
    text: entry.translated,
    detectedSource: entry.from,
    target: entry.to,
    sourceText: entry.source
  };
  outputCard.hidden = false;
  el('outDir').textContent = languageName(entry.to);
  updateBadge();
  showView('main');
});

el('btnClearHistory').addEventListener('click', async () => {
  state.historyEntries = await api.clearHistory();
  renderHistory();
});
el('btnExportJson').addEventListener('click', () => exportHistory('json'));
el('btnExportCsv').addEventListener('click', () => exportHistory('csv'));

el('btnRefreshUsage').addEventListener('click', refreshUsage);

function wireReveal(buttonId, fieldId) {
  el(buttonId).addEventListener('click', (event) => {
    const field = el(fieldId);
    const reveal = field.type === 'password';
    field.type = reveal ? 'text' : 'password';
    setIcon(event.currentTarget, reveal ? 'eye-off' : 'eye');
    setLabel(event.currentTarget, reveal ? 'Hide the key' : 'Show the key');
  });
}
wireReveal('btnRevealKey', 'deeplKey');
wireReveal('btnRevealWelcomeKey', 'welcomeKey');

RECORDERS.forEach((id) => {
  el(id).addEventListener('click', () => startRecording(el(id)));
});

['opacity', 'colBg', 'colAccent', 'colText', 'font', 'fontWeight'].forEach((id) => {
  el(id).addEventListener('input', previewAppearance);
});

buildThemeSelect();

el('btnSaveSettings').addEventListener('click', () => saveAll(el('settingsStatus')));
el('btnSaveShortcuts').addEventListener('click', () => saveAll(el('shortcutsStatus')));
el('btnSaveAppearance').addEventListener('click', () => saveAll(el('appearanceStatus')));

el('btnResetAll').addEventListener('click', async () => {
  setRecorder('hotkey', DEFAULT_SETTINGS.hotkey);
  setRecorder('selectionHotkey', DEFAULT_SETTINGS.selectionHotkey);
  setRecorder('ocrHotkey', DEFAULT_SETTINGS.ocrHotkey);
  el('autoTranslateClipboard').checked = false;
  el('keepHistory').checked = DEFAULT_SETTINGS.keepHistory;
  el('checkWriting').checked = false;
  el('autostart').checked = false;
  applyLanguageSettings(DEFAULT_SETTINGS);
  appearanceToControls(DEFAULT_APPEARANCE);
  applyAppearance(DEFAULT_APPEARANCE);
  await setZoom(DEFAULT_APPEARANCE.zoom, { persist: false });
  saveAll(el('settingsStatus'));
});

el('btnConnectDeepl').addEventListener('click', connectDeepl);

el('welcomeKey').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    connectDeepl();
  }
});

el('btnDeeplAccount').addEventListener('click', async () => {
  try {
    await api.openDeeplSignup();
  } catch (error) {
    fail(el('welcomeStatus'), api.describeError(error));
    fitWindow();
  }
});

el('btnSkipWelcome').addEventListener('click', skipWelcome);

el('btnHome').addEventListener('click', () => showView('main'));
el('btnHistory').addEventListener('click', () => showView(VIEWS.history.hidden ? 'history' : 'main'));
el('btnShortcuts').addEventListener('click', () => showView(VIEWS.shortcuts.hidden ? 'shortcuts' : 'main'));
el('btnSettings').addEventListener('click', () => showView(VIEWS.settings.hidden ? 'settings' : 'main'));
el('btnAppearance').addEventListener('click', () => showView(VIEWS.appearance.hidden ? 'appearance' : 'main'));
el('btnClose').addEventListener('click', () => api.hidePopup());
el('btnBackHistory').addEventListener('click', () => showView('main'));
el('btnBackShortcuts').addEventListener('click', () => showView('main'));
el('btnBackSettings').addEventListener('click', () => showView('main'));
el('btnBackAppearance').addEventListener('click', () => {
  applyAppearance(state.settings.appearance);
  showView('main');
});

document.addEventListener('keydown', (event) => {
  if (isRecording()) return;

  if (zoomFromKey(event)) return;

  if (event.key === 'Escape') {
    // An open list handles its own Escape; it only means "close the list".
    if (event.target.closest?.('option')) return;
    if (VIEWS.main.hidden && VIEWS.welcome.hidden) showView('main');
    else api.hidePopup();
  }
});

el('btnDismissUpdate').addEventListener('click', dismissUpdateBanner);

el('btnInstallUpdate').addEventListener('click', (event) => installUpdate(event.currentTarget));

api.listen('update-available', (event) => showUpdateBanner(event.payload));

api.listen('popup-shown', (event) => {
  syncUpdateBanner();
  showView('main');
  const clipboard = (event.payload && event.payload.clipboard) || '';
  if (clipboard.trim()) {
    src.value = clipboard;
    resetLongTextConfirmation();
    growInput();
    state.lastResult = null;
    translate();
  }
});

api.listen('open-view', (event) => showView(String(event.payload || 'main')));

loadSettings();
syncUpdateBanner();
