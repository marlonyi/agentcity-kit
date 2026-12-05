'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { agentCityStore, connectEngine, detectLang, persistAppearance, runDemo, t, type I18nKey } from '@agent-city/ui-core';
import { useAgentCity } from '@agent-city/ui-core/react';
import {
  ControlGrid, ControlRoom, DiffObservatory, Icon, MapView, MemoryPanel, ModeSwitch, ReplayView, SettingsView, type UiIconName,
} from '@agent-city/ui-2d';

type Tab = 'control' | '3d' | 'map' | 'diff' | 'memory' | 'replay' | 'settings';
const TABS: { id: Tab; key: I18nKey; icon: UiIconName }[] = [
  { id: 'control', key: 'tabs.control', icon: 'control' },
  { id: '3d', key: 'tabs.3d', icon: 'city' },
  { id: 'map', key: 'tabs.map', icon: 'map' },
  { id: 'diff', key: 'tabs.diff', icon: 'diff' },
  { id: 'memory', key: 'tabs.memory', icon: 'memory' },
  { id: 'replay', key: 'tabs.replay', icon: 'replay' },
  { id: 'settings', key: 'tabs.settings', icon: 'gear' },
];
const isTab = (v: string | null): v is Tab => TABS.some((x) => x.id === v);

const CityView = dynamic(() => import('./CityView').then((m) => m.CityView), {
  ssr: false,
  loading: () => <p className="ac-muted" style={{ padding: 16 }}>{t('tabs.loading3d', agentCityStore.getState().lang)}</p>,
});

/** Same origin when served by the engine; NEXT_PUBLIC_AGENTCITY_URL or the default port in dev. */
function engineBase(): string | undefined {
  const env = process.env.NEXT_PUBLIC_AGENTCITY_URL;
  if (env) return env;
  if (process.env.NODE_ENV === 'development') return 'http://127.0.0.1:4317';
  return undefined; // ui-core resolves to window.location origin
}

function City3DTab() {
  return (
    <main className="ac-grid ac-grid-map" style={{ gridTemplateColumns: '1fr' }}>
      <div className="ac-col">
        <div className="ac-toolbar"><ModeSwitch /></div>
        <CityView height="max(560px, calc(100vh - 210px))" />
      </div>
    </main>
  );
}

export function App() {
  const lang = useAgentCity((s) => s.lang);
  const [tab, setTab] = useState<Tab>('control');
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const l = params.get('lang');
    agentCityStore.getState().setLang(detectLang(l ?? undefined));
    const v = params.get('view');
    if (isTab(v)) setTab(v);
    const mode = params.get('mode');
    if (mode === 'city' || mode === 'focus') agentCityStore.getState().setViewMode(mode);
    // saved appearance; ?cityTheme= / ?cityQuality= / ?timeOfDay= override it for this visit (not saved)
    const stopPersist = persistAppearance(agentCityStore, {
      cityTheme: params.get('cityTheme') ?? undefined, cityQuality: params.get('cityQuality') ?? undefined, timeOfDay: params.get('timeOfDay') ?? undefined,
    });
    // NEXT_PUBLIC_AGENTCITY_DEMO=1 builds the public demo: no engine, simulated agents only.
    const demo = process.env.NEXT_PUBLIC_AGENTCITY_DEMO === '1' || params.get('demo') === '1';
    const client = demo ? runDemo({ loop: true }) : connectEngine(engineBase());
    // Marketplace theme packs installed with `agentcity pack install` (the engine serves them; never in the demo).
    if (!demo) {
      const base = engineBase() ?? window.location.origin;
      fetch(`${base}/themes`).then((r) => (r.ok ? r.json() : [])).then(
        (list: unknown) => agentCityStore.getState().setCustomThemes(Array.isArray(list) ? list : []),
        () => undefined,
      );
    }
    // ?approval=<requestId> (desktop/VS Code notifications): open Control on the session that is waiting.
    const approvalId = params.get('approval');
    let stopApproval = (): void => {};
    if (approvalId) {
      setTab('control');
      const focusApproval = (): boolean => {
        const a = agentCityStore.getState().approvals[approvalId];
        if (!a) return false;
        agentCityStore.getState().selectSession(a.event.session.id);
        return true;
      };
      if (!focusApproval()) {
        const unsub = agentCityStore.subscribe(() => { if (focusApproval()) unsub(); });
        const timer = setTimeout(unsub, 30_000);
        stopApproval = () => { clearTimeout(timer); unsub(); };
      }
    }
    return () => { stopApproval(); stopPersist(); client.close(); };
  }, []);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex((x) => x.id === tab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const id = TABS[next]!.id;
    setTab(id);
    tabRefs.current[id]?.focus();
  };

  const tabs = (
    <nav className="ac-tabs" role="tablist" aria-label={t('tabs.label', lang)} onKeyDown={onKey}>
      {TABS.map(({ id, key, icon }) => (
        <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`}
          tabIndex={tab === id ? 0 : -1} ref={(el) => { tabRefs.current[id] = el; }}
          className="ac-tab" onClick={() => setTab(id)}>
          <Icon name={icon} size={16} /> {t(key, lang)}
        </button>
      ))}
    </nav>
  );
  const panel = (node: ReactNode) => <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>{node}</div>;
  const content: Partial<Record<Tab, () => ReactNode>> = {
    '3d': () => <City3DTab />,
    map: () => <MapView />,
    diff: () => <DiffObservatory />,
    memory: () => <MemoryPanel />,
    replay: () => <ReplayView stage={<CityView height="42vh" />} />,
    settings: () => <SettingsView />,
  };
  const render = content[tab];
  return <ControlRoom header={tabs} content={panel(render ? render() : <ControlGrid />)} />;
}
