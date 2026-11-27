'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { agentCityStore, connectEngine, detectLang, runDemo, t } from '@agentcity/ui-core';
import { useAgentCity } from '@agentcity/ui-core/react';
import { ControlRoom } from '@agentcity/ui-2d';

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
  const [tab, setTab] = useState<'2d' | '3d'>('2d');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const l = params.get('lang');
    agentCityStore.getState().setLang(detectLang(l ?? undefined));
    if (params.get('view') === '3d') setTab('3d');
    const client = params.get('demo') === '1' ? runDemo({ loop: true }) : connectEngine(engineBase());
    return () => client.close();
  }, []);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const tabs = (
    <div className="ac-tabs" role="tablist" aria-label="views">
      {(['2d', '3d'] as const).map((id) => (
        <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="ac-view"
          className="ac-tab" onClick={() => setTab(id)}>
          {t(id === '2d' ? 'tabs.2d' : 'tabs.3d', lang)}
        </button>
      ))}
    </div>
  );

  return (
    <ControlRoom
      header={tabs}
      main={tab === '3d' ? <div id="ac-view" role="tabpanel" aria-labelledby="tab-3d"><CityView /></div> : undefined}
    />
  );
}
