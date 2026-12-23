import { DEFAULT_APPEARANCE } from '../shared/theme.js';

export const DEFAULT_SETTINGS = {
  hotkey: 'Alt+R',
  selectionHotkey: 'Alt+T',
  ocrHotkey: 'Alt+S',
  autoTranslateClipboard: false,
  keepHistory: true,
  checkWriting: null,
  deeplKey: '',
  primaryLang: 'PT-BR',
  secondaryLang: 'EN-US',
  formality: 'default',
  appearance: { ...DEFAULT_APPEARANCE }
};

export const state = {
  settings: { ...DEFAULT_SETTINGS },
  forcedTarget: null,
  lastResult: null,
  historyEntries: [],
  updateDismissed: false,
  skippedWelcome: false
};
