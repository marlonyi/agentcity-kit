'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import {
  agentCityStore, connectEngine, detectLang, persistAppearance, runDemo, selectSessionApprovals, t, type I18nKey,
} from '@agent-city/ui-core';
import { useAgentCity } from '@agent-city/ui-core/react';
import {
  ControlGrid, ControlRoom, DiffObservatory, Icon, MemoryPanel, ReplayView, SettingsView, type UiIconName,
} from '@agent-city/ui-2d';

type Tab = 'control' | '3d' | 'diff' | 'memory' | 'replay' | 'settings';
const TABS: { id: Tab; key: I18nKey; icon: UiIconName; section: 'live' | 'inspect' | 'system' }[] = [
  { id: 'control', key: 'tabs.control', icon: 'control', section: 'live' },
  { id: '3d', key: 'tabs.3d', icon: 'city', section: 'live' },
  { id: 'diff', key: 'tabs.diff', icon: 'diff', section: 'inspect' },
  { id: 'memory', key: 'tabs.memory', icon: 'memory', section: 'inspect' },
  { id: 'replay', key: 'tabs.replay', icon: 'replay', section: 'inspect' },
  { id: 'settings', key: 'tabs.settings', icon: 'gear', section: 'system' },
];
const isTab = (v: string | null): v is Tab => TABS.some((x) => x.id === v);

const Studio3DView = dynamic(() => import('./Studio3DView').then((m) => m.Studio3DView), {
  ssr: false,
  loading: () => <p className="ac-muted" style={{ padding: 16 }}>{t('tabs.loading3d', agentCityStore.getState().lang)}</p>,
});

/** Same origin when served by the engine; NEXT_PUBLIC_AGENTCITY_URL or the default port in dev. */
function engineBase(): string | undefined {
  const env = process.env.NEXT_PUBLIC_AGENTCITY_URL;
  if (env) return env;
  if (process.env.NODE_ENV === 'development') return 'http://127.0.0.1:4317';
  return undefined;
}

function Studio3DTab() {
  return (
    <main className="ac-studio-tab">
      <Studio3DView />
    </main>
  );
}

export function App() {
  const lang = useAgentCity((s) => s.lang);
  const approvals = useAgentCity(selectSessionApprovals);
  const [tab, setTab] = useState<Tab>('control');
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const l = params.get('lang');
    agentCityStore.getState().setLang(detectLang(l ?? undefined));
    const v = params.get('view');
    if (v === 'map') setTab('3d');
    else if (isTab(v)) setTab(v);
    const mode = params.get('mode');
    if (mode === 'city' || mode === 'focus') agentCityStore.getState().setViewMode(mode);
    const stopPersist = persistAppearance(agentCityStore, {
      cityTheme: params.get('cityTheme') ?? undefined, cityQuality: params.get('cityQuality') ?? undefined, timeOfDay: params.get('timeOfDay') ?? undefined,
    });
    const demo = process.env.NEXT_PUBLIC_AGENTCITY_DEMO === '1' || params.get('demo') === '1';
    const client = demo ? runDemo({ loop: true }) : connectEngine(engineBase());
    if (!demo) {
      const base = engineBase() ?? window.location.origin;
      fetch(`${base}/themes`).then((r) => (r.ok ? r.json() : [])).then(
        (list: unknown) => agentCityStore.getState().setCustomThemes(Array.isArray(list) ? list : []),
        () => undefined,
      );
    }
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
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = (i + 1) % TABS.length;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const id = TABS[next]!.id;
    setTab(id);
    tabRefs.current[id]?.focus();
  };

  const renderGroup = (section: 'live' | 'inspect' | 'system', heading: string) => (
    <div className="ac-rail-group" key={section}>
      <p className="ac-rail-heading">{heading}</p>
      {TABS.filter((x) => x.section === section).map(({ id, key, icon }) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`tab-${id}`}
          aria-selected={tab === id}
          aria-controls={`panel-${id}`}
          tabIndex={tab === id ? 0 : -1}
          ref={(el) => { tabRefs.current[id] = el; }}
          className="ac-rail-tab"
          onClick={() => setTab(id)}
        >
          <Icon name={icon} size={15} />
          <span className="ac-rail-tab-label">{t(key, lang)}</span>
          {id === 'control' && approvals.length > 0 ? (
            <span className="ac-pill ac-pill-signal">{approvals.length}</span>
          ) : null}
        </button>
      ))}
    </div>
  );

  const sidebarNav = (
    <nav className="ac-rail-tabs" role="tablist" aria-orientation="vertical" aria-label={t('tabs.label', lang)} onKeyDown={onKey}>
      {renderGroup('live', lang === 'es' ? 'OPERACIÓN EN VIVO' : 'LIVE OPERATIONS')}
      {renderGroup('inspect', lang === 'es' ? 'OBSERVATORIO' : 'OBSERVATORY')}
      {renderGroup('system', lang === 'es' ? 'SISTEMA' : 'SYSTEM')}
    </nav>
  );

  const panel = (node: ReactNode) => (
    <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="ac-tabpanel">
      {node}
    </div>
  );

  const content: Partial<Record<Tab, () => ReactNode>> = {
    '3d': () => <Studio3DTab />,
    diff: () => <DiffObservatory />,
    memory: () => <MemoryPanel />,
    replay: () => <ReplayView stage={<Studio3DView embedded height="40vh" />} />,
    settings: () => <SettingsView />,
  };

  const render = content[tab];
  const navItems = TABS.map(({ id, key, icon }) => ({ id, label: t(key, lang), icon }));

  return (
    <ControlRoom
      sidebar={sidebarNav}
      content={panel(render ? render() : <ControlGrid />)}
      navItems={navItems}
      activeTab={tab}
      onNavigate={(id) => { if (isTab(id)) setTab(id); }}
    />
  );
}
