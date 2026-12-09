import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { Moon, Sun } from 'lucide-react';

export type UiTheme = 'light' | 'dark';
export type MonitorFilter = 'amber' | 'graphite' | 'ceramic' | 'classic';
export const MONITOR_FILTERS: readonly MonitorFilter[] = ['amber', 'graphite', 'ceramic', 'classic'] as const;

const THEME_KEY = 'agentcity.uiTheme';
const FILTER_KEY = 'agentcity.monitorFilter';
const CRT_KEY = 'agentcity.crtScanlines';

function readStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

function readInitialTheme(defaultTheme: UiTheme): UiTheme {
  const saved = readStorage(THEME_KEY);
  return saved === 'light' || saved === 'dark' ? saved : defaultTheme;
}

function readInitialFilter(): MonitorFilter {
  const saved = readStorage(FILTER_KEY);
  return saved === 'amber' || saved === 'graphite' || saved === 'ceramic' || saved === 'classic' ? saved : 'amber';
}

function readInitialCrt(): boolean {
  const saved = readStorage(CRT_KEY);
  return saved === null ? true : saved === '1';
}

type ThemeContextValue = {
  theme: UiTheme;
  setTheme: (next: UiTheme) => void;
  toggleTheme: () => void;
  monitorFilter: MonitorFilter;
  setMonitorFilter: (next: MonitorFilter) => void;
  crtScanlines: boolean;
  setCrtScanlines: (next: boolean) => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  setTheme: () => undefined,
  toggleTheme: () => undefined,
  monitorFilter: 'amber',
  setMonitorFilter: () => undefined,
  crtScanlines: true,
  setCrtScanlines: () => undefined,
});

export function ThemeProvider({ defaultTheme = 'light', children }: { defaultTheme?: UiTheme; children: ReactNode }) {
  const [theme, setThemeState] = useState<UiTheme>(() => readInitialTheme(defaultTheme));
  const [monitorFilter, setMonitorFilterState] = useState<MonitorFilter>(() => readInitialFilter());
  const [crtScanlines, setCrtScanlinesState] = useState<boolean>(() => readInitialCrt());

  const setTheme = useCallback((next: UiTheme) => {
    setThemeState(next);
    writeStorage(THEME_KEY, next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: UiTheme = prev === 'light' ? 'dark' : 'light';
      writeStorage(THEME_KEY, next);
      return next;
    });
  }, []);

  const setMonitorFilter = useCallback((next: MonitorFilter) => {
    setMonitorFilterState(next);
    writeStorage(FILTER_KEY, next);
  }, []);

  const setCrtScanlines = useCallback((next: boolean) => {
    setCrtScanlinesState(next);
    writeStorage(CRT_KEY, next ? '1' : '0');
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.acTheme = theme;
    }
  }, [theme]);

  return (
    <ThemeContext.Provider
      value={{ theme, setTheme, toggleTheme, monitorFilter, setMonitorFilter, crtScanlines, setCrtScanlines }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useUiTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

/** Radix UI Switch styled as a precision hardware Daylight / Nocturnal toggle. */
export function ThemeSwitch({ labelLight = 'Daylight', labelDark = 'Nocturnal' }: { labelLight?: string; labelDark?: string }) {
  const { theme, setTheme } = useUiTheme();
  const isDark = theme === 'dark';
  return (
    <div className="ac-theme-switch">
      <Sun size={13} className={!isDark ? 'ac-theme-ico-on' : 'ac-muted'} aria-hidden="true" />
      <SwitchPrimitive.Root
        checked={isDark}
        onCheckedChange={(checked) => setTheme(checked ? 'dark' : 'light')}
        aria-label={isDark ? labelDark : labelLight}
        className="ac-ui-switch"
      >
        <SwitchPrimitive.Thumb className="ac-ui-switch-thumb" />
      </SwitchPrimitive.Root>
      <Moon size={13} className={isDark ? 'ac-theme-ico-on' : 'ac-muted'} aria-hidden="true" />
      <span className="ac-theme-label">{isDark ? labelDark : labelLight}</span>
    </div>
  );
}
