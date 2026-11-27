'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { agentCityStore, connectEngine, detectLang, runDemo, t } from '@agentcity/ui-core';
import { useAgentCity } from '@agentcity/ui-core/react';
import { ControlRoom, MemoryPanel, ReplayView } from '@agentcity/ui-2d';

type Tab = 'control' | '3d' | 'memory' | 'replay';
const TABS: { id: Tab; key: 'tabs.control' | 'tabs.3d' | 'tabs.memory' | 'tabs.replay' }[] = [
  { id: 'control', key: 'tabs.control' }, { id: '3d', key: 'tabs.3d' }, { id: 'memory', key: 'tabs.memory' }, { id: 'replay', key: 'tabs.replay' },
];
const isTab = (v: string | null): v is Tab => TABS.some((x) => x.id === v);

const CityView = dynamic(() => import('./CityView').then((m) => m.CityView), {
  ssr: false,
  loading: () => <p style={{ color: '#9da7b3', padding: 12 }}>…</p>,
});

/** Same origin when served by the engine; NEXT_PUBLIC_AGENTCITY_URL or the default port in dev. */
function engineBase(): string | undefined {
  const env = process.env.NEXT_PUBLIC_AGENTCITY_URL;
  if (env) return env;
  if (process.env.NODE_ENV === 'development') return 'http://127.0.0.1:4317';
  return undefined; // ui-core resolves to window.location origin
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
    const client = params.get('demo') === '1' ? runDemo({ loop: true }) : connectEngine(engineBase());
    return () => client.close();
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
    <div className="ac-tabs" role="tablist" aria-label={t('tabs.label', lang)} onKeyDown={onKey}>
      {TABS.map(({ id, key }) => (
        <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`}
          tabIndex={tab === id ? 0 : -1} ref={(el) => { tabRefs.current[id] = el; }}
          className="ac-tab" onClick={() => setTab(id)}>
          {t(key, lang)}
        </button>
      ))}
    </div>
  );
  const panel = (node: ReactNode) => <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>{node}</div>;

  return (
    <ControlRoom
      header={tabs}
      main={tab === '3d' ? panel(<CityView />) : undefined}
      content={tab === 'memory' ? panel(<MemoryPanel />) : tab === 'replay' ? panel(<ReplayView stage={<CityView />} />) : undefined}
    />
  );
}
