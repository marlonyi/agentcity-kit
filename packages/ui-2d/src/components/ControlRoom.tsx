import type { ReactNode } from 'react';
import type { AgentCityStore, EngineClient } from '@agent-city/ui-core';
import { AgentCityProvider, useSel } from '../context.js';
import { controlRoomCss } from '../styles.js';
import { AgentList, ApprovalGate, ConnectionBar, Controls, IntentMap, ReplaySlider, SessionList, Timeline } from './parts.js';
import { CityOverview, FocusStage, ModeSwitch } from './modes.js';

export type ControlRoomProps = {
  store?: AgentCityStore;
  /** Defaults to the latest client created by connectEngine/runDemo. */
  client?: EngineClient;
  /** Rendered between the bar and the panels (e.g. tabs to the 3D city). */
  header?: ReactNode;
  /** Replaces the timeline slot in the centre column (e.g. the 3D city); the 2D panels stay around it. */
  main?: ReactNode;
  /** Replaces the whole control grid (e.g. the Memory or Replay views). */
  content?: ReactNode;
  /** Set false if the host already injects controlRoomCss. */
  injectStyles?: boolean;
};

/** Default control grid: sessions and crew on the left, the stage in the centre, the gate on the right. */
export function ControlGrid({ main }: { main?: ReactNode }) {
  const mode = useSel((s) => s.viewMode);
  return (
    <main className="ac-grid">
      <div className="ac-col">
        <SessionList />
        <AgentList />
      </div>
      <div className="ac-col">
        <div className="ac-toolbar">
          <ModeSwitch />
          <span className="ac-grow" />
          <Controls />
        </div>
        {mode === 'focus' ? <><FocusStage /><IntentMap /></> : <CityOverview />}
        <ReplaySlider />
        {main ?? <Timeline />}
      </div>
      <div className="ac-col ac-col-side">
        <ApprovalGate />
        {mode === 'city' ? <IntentMap /> : null}
      </div>
    </main>
  );
}

export function ControlRoom({ store, client, header, main, content, injectStyles = true }: ControlRoomProps) {
  return (
    <AgentCityProvider store={store} client={client}>
      <div className="ac-root">
        {injectStyles ? <style>{controlRoomCss}</style> : null}
        <ConnectionBar />
        {header}
        {content ?? <ControlGrid main={main} />}
      </div>
    </AgentCityProvider>
  );
}
