import type { ReactNode } from 'react';
import type { AgentCityStore, EngineClient } from '@agentcity/ui-core';
import { AgentCityProvider } from '../context.js';
import { controlRoomCss } from '../styles.js';
import { AgentList, ApprovalGate, ConnectionBar, Controls, IntentMap, ReplaySlider, SessionList, Timeline } from './parts.js';

export type ControlRoomProps = {
  store?: AgentCityStore;
  /** Defaults to the latest client created by connectEngine/runDemo. */
  client?: EngineClient;
  /** Rendered between the bar and the panels (e.g. tabs to the 3D city). */
  header?: ReactNode;
  /** Replaces the centre column (e.g. the 3D city); the 2D panels stay available around it. */
  main?: ReactNode;
  /** Replaces the whole control grid (e.g. the Memory or Replay views). */
  content?: ReactNode;
  /** Set false if the host already injects controlRoomCss. */
  injectStyles?: boolean;
};

export function ControlRoom({ store, client, header, main, content, injectStyles = true }: ControlRoomProps) {
  return (
    <AgentCityProvider store={store} client={client}>
      <div className="ac-root">
        {injectStyles ? <style>{controlRoomCss}</style> : null}
        <ConnectionBar />
        {header}
        {content ?? (
        <main className="ac-grid">
          <div className="ac-col">
            <SessionList />
            <AgentList />
          </div>
          <div className="ac-col">
            <Controls />
            <ReplaySlider />
            {main ?? <Timeline />}
          </div>
          <div className="ac-col">
            <ApprovalGate />
            <IntentMap />
          </div>
        </main>
        )}
      </div>
    </AgentCityProvider>
  );
}
