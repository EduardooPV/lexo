import * as api from '../shared/api.js';
import { setErrorStatus } from '../shared/status.js';
import { applyAppearance } from '../shared/theme.js';
import { el, src, VIEWS } from './dom.js';
import { state } from './state.js';
import { loadHistory } from './history.js';
import { refreshUsage } from './settings.js';
import { appearanceToControls, syncThemeSelect } from './appearance.js';

const VIEW_BUTTONS = {
  main: 'btnHome',
  history: 'btnHistory',
  appearance: 'btnAppearance',
  shortcuts: 'btnShortcuts',
  settings: 'btnSettings'
};

// Height the app last asked for, in CSS pixels. A window height that differs
// from it was set by the user dragging the edge, not by us.
let requestedHeight = 0;
let requestedContentHeight = 0;
let requestedZoom = 1;
let customHeight = false;
let currentView = '';
let resizeTimer = 0;
let pendingResize = Promise.resolve();

function currentZoom() {
  return (state.settings.appearance && state.settings.appearance.zoom) || 1;
}

export function fitWindow() {
  requestAnimationFrame(() => {
    if (customHeight) return;
    const content = el('app').scrollHeight;
    const height = currentView === 'main' ? content : Math.min(content, PANEL_MAX_HEIGHT);
    if (height === requestedContentHeight && currentZoom() === requestedZoom &&
        Math.abs(window.innerHeight - requestedHeight) <= 4) return;
    resizeToContentHeight(height);
  });
}

function resizeToContentHeight(height) {
  const zoom = currentZoom();
  requestedHeight = Math.ceil(height);
  requestedContentHeight = height;
  requestedZoom = zoom;
  const request = api.resizeWindow(Math.ceil(requestedHeight * zoom)).then((appliedHeight) => {
    if (request === pendingResize && Number.isFinite(appliedHeight)) {
      requestedHeight = appliedHeight / zoom;
    }
  }).catch(() => {});
  pendingResize = request;
}

function setCustomHeight(value) {
  customHeight = value;
  el('app').classList.toggle('is-custom-height', value);
}

// Panels longer than this scroll, with their buttons always in view.
const PANEL_MAX_HEIGHT = 480;
const INPUT_MAX_HEIGHT = 220;

// The input grows with what is typed or pasted, up to a limit, then scrolls.
// In a user-sized window the layout stretches it instead.
export function growInput() {
  const input = el('src');
  input.style.height = '';
  if (!customHeight && input.scrollHeight > input.clientHeight) {
    input.style.height = `${Math.min(input.scrollHeight + 2, INPUT_MAX_HEIGHT)}px`;
  }
  fitWindow();
}

// After a zoom change the window keeps its logical height, so a user-chosen
// height is re-sent in the new scale; an auto-fitted one just refits.
export function refitAfterZoom(cssHeight) {
  if (customHeight) {
    resizeToContentHeight(cssHeight);
  } else {
    fitWindow();
  }
}

window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(async () => {
    await pendingResize;
    if (!requestedHeight) return;
    if (Math.abs(window.innerHeight - requestedHeight) > 4) {
      setCustomHeight(true);
    } else if (!customHeight) {
      fitWindow();
    }
  }, 120);
});

// An empty status takes no room at all, so writing one grows the window and
// clearing one has to shrink it back — nothing else runs when the toast fades.
export function toast(node, text, ms = 2200) {
  node.classList.remove('error');
  node.textContent = text;
  fitWindow();
  clearTimeout(node._timer);
  node._timer = setTimeout(() => {
    node.textContent = '';
    fitWindow();
  }, ms);
}

export function fail(node, text) {
  clearTimeout(node._timer);
  setErrorStatus(node, text);
  fitWindow();
}

export function needsWelcome() {
  return !state.skippedWelcome && !String(state.settings.deeplKey || '').trim();
}

export function showView(name) {
  const view = name === 'main' && needsWelcome() ? 'welcome' : name;
  if (!Object.hasOwn(VIEWS, view)) return;
  // Each page gets its own height; a height the user dragged only holds while
  // they stay on the same page.
  if (view !== currentView) {
    setCustomHeight(false);
    el('src').style.height = '';
  }
  currentView = view;
  Object.entries(VIEWS).forEach(([key, node]) => { node.hidden = key !== view; });
  el('app').scrollTop = 0;
  VIEWS[view].scrollTop = 0;
  for (const [key, id] of Object.entries(VIEW_BUTTONS)) {
    const button = el(id);
    if (key === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }

  if (view === 'main') {
    src.focus({ preventScroll: true });
    src.select();
  } else if (view === 'welcome') {
    el('welcomeKey').focus();
  } else {
    VIEWS[view].querySelector('.panel-title').focus({ preventScroll: true });
  }
  if (view === 'welcome') {
    el('welcomeStatus').classList.remove('error');
    el('welcomeStatus').textContent = '';
  }
  if (view === 'history') {
    el('historySearch').value = '';
    loadHistory();
  }
  if (view === 'shortcuts') {
    el('shortcutsStatus').classList.remove('error');
    el('shortcutsStatus').textContent = '';
  }
  if (view === 'settings') {
    el('settingsStatus').textContent = '';
    refreshUsage();
  }
  if (view === 'appearance') {
    el('appearanceStatus').textContent = '';
    appearanceToControls(state.settings.appearance);
    applyAppearance(state.settings.appearance);
    syncThemeSelect();
  }
  fitWindow();
}
