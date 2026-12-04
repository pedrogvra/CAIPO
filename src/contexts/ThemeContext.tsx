'use client';

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';

type Theme = 'light' | 'dark';

const storageKey = 'caipo-theme';
const themeChange = 'caipo:theme-change';
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
let activeTheme: Theme | null = null;
let themeSwitchVersion = 0;

function currentTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  if (activeTheme === null) {
    try {
      const savedTheme = localStorage.getItem(storageKey);
      if (savedTheme === 'light' || savedTheme === 'dark') activeTheme = savedTheme;
    } catch { /* Fall back to the theme initialized on the document. */ }
    if (activeTheme === null) activeTheme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  }
  return activeTheme;
}

function applyTheme(theme: Theme) {
  if (theme === currentTheme()) return;
  activeTheme = theme;
  themeSwitchVersion++;
  document.documentElement.dataset.themeSwitching = 'true';
  window.dispatchEvent(new Event(themeChange));
}

function commitTheme(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  const version = themeSwitchVersion;
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      if (version === themeSwitchVersion) delete root.dataset.themeSwitching;
    });
  });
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
  const initialMount = useRef(true);
  useIsomorphicLayoutEffect(() => {
    if (initialMount.current) {
      initialMount.current = false;
      const initialTheme = currentTheme();
      if (document.documentElement.dataset.theme !== initialTheme || document.documentElement.dataset.themeSwitching) {
        commitTheme(initialTheme);
      }
      return;
    }
    commitTheme(theme);
  }, [theme]);
  return { theme, setTheme, toggleTheme };
}
