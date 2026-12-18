import * as api from '../shared/api.js';
import { applyAppearance } from '../shared/theme.js';
import { el, src, VIEWS } from './dom.js';
import { state } from './state.js';
import { loadHistory } from './history.js';
import { refreshUsage } from './settings.js';
import { appearanceToControls, syncThemeSelect } from './appearance.js';

// Height the window was last given, in CSS pixels. A window height that differs
// from it was set by the user dragging the edge, not by us.
let requestedHeight = 0;
let customHeight = false;
let currentView = '';
let resizeTimer = 0;
let lastFitAt = 0;

// A resize event right after our own resize_window call is the echo of it.
const ECHO_MS = 300;

function currentZoom() {
  return (state.settings.appearance && state.settings.appearance.zoom) || 1;
}

// The height the page needs, in CSS pixels. The app shell is capped to the
// window and its view scrolls, so each child is measured by its full content
// height, not by what is currently visible.
export function naturalHeight() {
  return [...el('app').children]
    .filter((node) => !node.hidden)
    .reduce((sum, node) => sum + Math.max(node.offsetHeight, node.scrollHeight), 0);
}

export function fitWindow() {
  requestAnimationFrame(async () => {
    if (customHeight) return;
    const wanted = Math.ceil(naturalHeight());
    if (requestedHeight && wanted === requestedHeight) return;

    const zoom = currentZoom();
    lastFitAt = performance.now();
    requestedHeight = wanted;
    try {
      const applied = await api.resizeWindow(Math.ceil(wanted * zoom));
      // The screen may have capped it: remember what the window really got.
      if (typeof applied === 'number') requestedHeight = Math.round(applied / zoom);
    } catch (_) {
      requestedHeight = 0;
    }
    lastFitAt = performance.now();
  });
}

const INPUT_MAX_HEIGHT = 220;

// The input grows with what is typed or pasted, up to a limit, then scrolls.
// In a user-sized window the input is stretched by the layout instead.
export function growInput() {
  const input = el('src');
  input.style.height = '';
  if (!customHeight && input.scrollHeight > input.clientHeight) {
    input.style.height = `${Math.min(input.scrollHeight + 2, INPUT_MAX_HEIGHT)}px`;
  }
  fitWindow();
}

export function hasCustomHeight() {
  return customHeight;
}

function setCustomHeight(value) {
  customHeight = value;
  el('app').classList.toggle('is-custom-height', value);
}

// After a zoom change the window keeps its logical height, so a user-chosen
// height is re-sent in the new scale; an auto-fitted one just refits.
export function refitAfterZoom(cssHeight) {
  requestedHeight = 0;
  if (customHeight) {
    lastFitAt = performance.now();
    requestedHeight = cssHeight;
    api.resizeWindow(Math.ceil(cssHeight * currentZoom())).catch(() => {});
  } else {
    fitWindow();
  }
}

window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!requestedHeight || customHeight) return;
    if (performance.now() - lastFitAt < ECHO_MS) return;
    if (Math.abs(window.innerHeight - requestedHeight) > 4) {
      setCustomHeight(true);
    } else {
      // Only the width changed: the text reflowed, so the height may too.
      fitWindow();
    }
  }, 150);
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
  node.classList.add('error');
  node.textContent = text;
  fitWindow();
}

export function needsWelcome() {
  return !state.skippedWelcome && !String(state.settings.deeplKey || '').trim();
}

export function showView(name) {
  const view = name === 'main' && needsWelcome() ? 'welcome' : name;
  // Each page gets its own height; a height the user dragged only holds while
  // they stay on the same page.
  if (view !== currentView) {
    setCustomHeight(false);
    el('src').style.height = '';
  }
  currentView = view;
  Object.entries(VIEWS).forEach(([key, node]) => { node.hidden = key !== view; });

  if (view === 'main') {
    src.focus();
    src.select();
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
