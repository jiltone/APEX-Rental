import * as SystemUI from 'expo-system-ui';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { kv } from '../data/kv';
import { themes, type Theme } from './tokens';

export type ThemeChoice = 'dark' | 'light' | 'system';

const KEY = 'apex-manager/theme';
const isChoice = (value: string | null): value is ThemeChoice =>
  value === 'dark' || value === 'light' || value === 'system';

const ThemeContext = createContext<Theme>(themes.dark);
const ChoiceContext = createContext<{ choice: ThemeChoice; choose: (choice: ThemeChoice) => void }>({
  choice: 'dark',
  choose: () => {},
});

/** Applies the theme chosen on this phone. Renders nothing until the saved choice is read, to avoid a flash. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [choice, setChoice] = useState<ThemeChoice>();

  useEffect(() => {
    kv.getItem(KEY).then(
      (saved) => setChoice(isChoice(saved) ? saved : 'dark'),
      () => setChoice('dark'),
    );
  }, []);

  const scheme = choice === 'system' ? (system === 'light' ? 'light' : 'dark') : (choice ?? 'dark');
  const theme = themes[scheme];

  useEffect(() => {
    if (!choice) return;
    // Keeps system parts such as keyboards and prompts in the same theme. Not available on web.
    Appearance.setColorScheme?.(choice === 'system' ? 'unspecified' : choice);
  }, [choice]);
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.colors.bg).catch(() => {});
  }, [theme]);

  if (!choice) return null;
  const choose = (next: ThemeChoice) => {
    setChoice(next);
    kv.setItem(KEY, next).catch(() => {});
  };
  return (
    <ChoiceContext.Provider value={{ choice, choose }}>
      <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
    </ChoiceContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
export const useThemeChoice = () => useContext(ChoiceContext);

const built = new WeakMap<object, Map<Theme, unknown>>();

/** Styles for the current theme. Each stylesheet is built once per theme and shared. */
export function useStyles<T>(make: (theme: Theme) => T): T {
  const theme = useTheme();
  const cache = built.get(make) ?? new Map<Theme, unknown>();
  built.set(make, cache);
  if (!cache.has(theme)) cache.set(theme, make(theme));
  return cache.get(theme) as T;
}
