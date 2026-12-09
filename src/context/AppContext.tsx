import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { db } from '../db/database';
import { defaultProfile, defaultSettings } from '../db/defaults';
import { useMediaQuery } from '../hooks/useMediaQuery';
import type { MonthKey, Profile, Settings } from '../types';
import { financialMonthOf, periodOf, todayISO, type Period } from '../utils/dates';

interface AppState {
  ready: boolean;
  settings: Settings;
  profile: Profile;
  currency: string;
  /** Valores ocultos (modo privacidade). */
  hidden: boolean;
  toggleHidden: () => void;
  resolvedTheme: 'light' | 'dark';
  month: MonthKey;
  setMonth: (m: MonthKey) => void;
  period: Period;
  currentMonth: MonthKey;
}

const Ctx = createContext<AppState | null>(null);
const FALLBACK_SETTINGS = defaultSettings(new Date(0).toISOString());
const FALLBACK_PROFILE = defaultProfile(new Date(0).toISOString());
const HIDE_KEY = 'nexofin:hidden';
const THEME_KEY = 'nexofin:theme';

export function AppProvider({ children }: { children: ReactNode }) {
  const settingsRow = useLiveQuery(() => db.settings.get('me'), []);
  const profileRow = useLiveQuery(() => db.profile.get('me'), []);
  const settings = settingsRow ?? FALLBACK_SETTINGS;
  const profile = profileRow ?? FALLBACK_PROFILE;
  const ready = settingsRow !== undefined && profileRow !== undefined;

  // Tema
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const resolvedTheme = settings.theme === 'system' ? (prefersDark ? 'dark' : 'light') : settings.theme;
  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.theme = resolvedTheme;
    localStorage.setItem(THEME_KEY, settings.theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', resolvedTheme === 'dark' ? '#0b0d12' : '#f6f7f9');
  }, [resolvedTheme, settings.theme, ready]);

  // Privacidade: preferência padrão vem das configurações; alternância vale para a sessão do aparelho
  const [hiddenOverride, setHiddenOverride] = useState<boolean | null>(() => {
    const v = localStorage.getItem(HIDE_KEY);
    return v === null ? null : v === '1';
  });
  const hidden = hiddenOverride ?? settings.hideValuesByDefault;
  const toggleHidden = useCallback(() => {
    setHiddenOverride((prev) => {
      const next = !(prev ?? settings.hideValuesByDefault);
      localStorage.setItem(HIDE_KEY, next ? '1' : '0');
      return next;
    });
  }, [settings.hideValuesByDefault]);

  // Hoje: atualizado ao voltar para o app e a cada minuto, para o mês virar sozinho
  // mesmo com o app aberto em segundo plano desde o mês anterior.
  const [today, setToday] = useState(todayISO);
  useEffect(() => {
    const refresh = () => setToday(todayISO());
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, []);

  // Mês selecionado: só fica guardado quando a pessoa escolhe outro mês; senão acompanha o atual.
  const currentMonth = financialMonthOf(today, settings.monthStartDay);
  const [picked, setPicked] = useState<MonthKey | null>(() => sessionStorage.getItem('nexofin:month'));
  const month = picked ?? currentMonth;
  const setMonth = useCallback(
    (m: MonthKey) => {
      if (m === currentMonth) sessionStorage.removeItem('nexofin:month');
      else sessionStorage.setItem('nexofin:month', m);
      setPicked(m === currentMonth ? null : m);
    },
    [currentMonth],
  );
  const period = useMemo(() => periodOf(month, settings.monthStartDay), [month, settings.monthStartDay]);

  const value = useMemo<AppState>(
    () => ({ ready, settings, profile, currency: profile.currency || 'BRL', hidden, toggleHidden, resolvedTheme, month, setMonth, period, currentMonth }),
    [ready, settings, profile, hidden, toggleHidden, resolvedTheme, month, setMonth, period, currentMonth],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp fora do AppProvider');
  return v;
}
