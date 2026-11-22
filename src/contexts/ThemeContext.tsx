'use client';

import { useSyncExternalStore } from 'react';

type Theme = 'light' | 'dark';

const storageKey = 'caipo-theme';
const themeChange = 'caipo:theme-change';

function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  window.dispatchEvent(new Event(themeChange));
}

function subscribe(onChange: () => void) {
  const syncTheme = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) {
      const theme = event.newValue === 'dark' ? 'dark' : 'light';
      if (theme !== currentTheme()) applyTheme(theme);
    }
  };
  window.addEventListener(themeChange, onChange);
  window.addEventListener('storage', syncTheme);
  return () => {
    window.removeEventListener(themeChange, onChange);
    window.removeEventListener('storage', syncTheme);
  };
}

function setTheme(theme: Theme) {
  applyTheme(theme);
  try { localStorage.setItem(storageKey, theme); } catch { /* The theme still applies to the current tab. */ }
}

function toggleTheme() {
  setTheme(currentTheme() === 'light' ? 'dark' : 'light');
}

export function useCaipoTheme() {
  const theme = useSyncExternalStore(subscribe, currentTheme, (): Theme => 'light');
  return { theme, setTheme, toggleTheme };
}
