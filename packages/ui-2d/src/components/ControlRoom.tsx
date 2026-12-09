import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Command as CommandIcon, HelpCircle } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { Toaster } from 'sonner';
import { LANGS, type AgentCityStore, type EngineClient } from '@agent-city/ui-core';
import { AgentCityProvider, useCtx, useSel, useT } from '../context.js';
import { controlRoomCss } from '../styles.js';
import { ThemeProvider, ThemeSwitch, useUiTheme, type UiTheme } from '../theme.js';
import { AgentList, ApprovalGate, ConnectionBar, Controls, IntentMap, ReplaySlider, SessionList, Timeline } from './parts.js';
import { CityOverview, FocusStage, ModeSwitch } from './modes.js';
import { CommandPalette, type CommandNavItem } from './CommandPalette.js';
import { Logo } from './icons.js';
import { TokenTelemetryDeck } from './TokenTelemetryDeck.js';
import { hasSeenTour, startOnboardingTour, TOUR_LABELS, type TourId } from './OnboardingTour.js';
import { UiSelectField, UiTooltipProvider } from '../ui/primitives.js';

export type ControlRoomProps = {
  store?: AgentCityStore;
  /** Defaults to the latest client created by connectEngine/runDemo. */
  client?: EngineClient;
  /** Rendered between the bar and the panels (legacy horizontal header slot). */
  header?: ReactNode;
  /** Left navigation rail content; switches ControlRoom into the full-bleed workstation shell. */
  sidebar?: ReactNode;
  /** Replaces the timeline slot in the centre column (e.g. the 3D city); the 2D panels stay around it. */
  main?: ReactNode;
  /** Replaces the whole control grid (e.g. the Memory or Replay views). */
  content?: ReactNode;
  /** Set false if the host already injects controlRoomCss. */
  injectStyles?: boolean;
  /** Optional default UI chassis theme ('light' = Daylight Ceramic, 'dark' = Nocturnal Graphite). */
  defaultTheme?: UiTheme;
  /** Optional navigation targets exposed inside the ⌘K command palette. */
  navItems?: CommandNavItem[];
  onNavigate?: (id: string) => void;
  /** Currently active tab id, used to launch contextual per-view tutorials. */
  activeTab?: TourId;
};

/** Full-bleed split-pane control workstation: top telemetry deck + 3 hairline-divided panes. */
export function ControlGrid({ main }: { main?: ReactNode }) {
  const mode = useSel((s) => s.viewMode);
  return (
    <div className="ac-workstation">
      <TokenTelemetryDeck />
      <main className="ac-split">
        <aside className="ac-pane ac-pane-roster">
          <SessionList />
          <AgentList />
        </aside>
        <section className="ac-pane ac-pane-stage">
          <div className="ac-stage-bar">
            <ModeSwitch />
            <span className="ac-grow" />
            <Controls />
          </div>
          {mode === 'focus' ? <FocusStage /> : <CityOverview />}
          <ReplaySlider />
          {main ?? <Timeline />}
        </section>
        <aside className="ac-pane ac-pane-inspector">
          <ApprovalGate />
          <IntentMap />
        </aside>
      </main>
    </div>
  );
}

/** Left sidebar rail chrome: brand, live status LED, nav slot, and bottom utility dock. */
function WorkstationRail({
  nav,
  onOpenCommand,
  onStartTour,
  activeTab,
}: {
  nav: ReactNode;
  onOpenCommand: () => void;
  onStartTour: () => void;
  activeTab?: TourId;
}) {
  const tr = useT();
  const conn = useSel((s) => s.connection);
  const lang = useSel((s) => s.lang);
  const { store } = useCtx();
  const label = conn.demo ? tr('conn.demo') : tr(`conn.${conn.status}`);

  return (
    <aside className="ac-rail" role="banner">
      <div className="ac-rail-brand">
        <Logo size={32} />
        <div className="ac-brand">
          <div className="ac-brand-row">
            <h1 className="ac-title">AgentCity</h1>
            <span className="ac-model-code">AC-01</span>
          </div>
          <p className="ac-tagline">{tr('app.tagline')}</p>
        </div>
      </div>

      <div className="ac-rail-status">
        <div role="status" aria-live="polite" className={`ac-conn ac-conn-${conn.demo ? 'demo' : conn.status}`}>
          <span className="ac-dot" aria-hidden="true" />
          <span className="ac-conn-txt">{label}</span>
          {conn.status === 'closed' && conn.retryInMs ? (
            <span className="ac-muted"> · {tr('conn.retry', { s: Math.ceil(conn.retryInMs / 1000) })}</span>
          ) : null}
        </div>
      </div>

      <div className="ac-rail-nav">{nav}</div>

      <div className="ac-rail-dock">
        <button type="button" className="ac-cmd-trigger ac-cmd-full" onClick={onStartTour} aria-label={lang === 'es' ? 'Iniciar tutorial de esta vista' : 'Start tour for this view'}>
          <HelpCircle size={13} aria-hidden="true" />
          <span>
            {lang === 'es'
              ? `Tutorial · ${TOUR_LABELS[activeTab ?? 'menu'].es}`
              : `Tour · ${TOUR_LABELS[activeTab ?? 'menu'].en}`}
          </span>
          <span className="ac-grow" />
          <kbd>?</kbd>
        </button>

        <button type="button" className="ac-cmd-trigger ac-cmd-full" onClick={onOpenCommand} aria-label="Command palette">
          <CommandIcon size={13} aria-hidden="true" />
          <span>{lang === 'es' ? 'Comandos' : 'Command Deck'}</span>
          <span className="ac-grow" />
          <kbd>⌘K</kbd>
        </button>

        <div className="ac-rail-dock-row">
          <ThemeSwitch
            labelLight={lang === 'es' ? 'Claro' : 'Day'}
            labelDark={lang === 'es' ? 'Oscuro' : 'Night'}
          />
          <UiSelectField
            label={tr('lang.switch')}
            hideLabel
            value={lang}
            aria-label={tr('lang.switch')}
            onChange={(e) => store.getState().setLang(e.target.value as 'es' | 'en')}
          >
            {LANGS.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
          </UiSelectField>
        </div>
      </div>
    </aside>
  );
}

function ControlRoomShell({
  header, sidebar, main, content, injectStyles, navItems, onNavigate, activeTab,
}: Pick<ControlRoomProps, 'header' | 'sidebar' | 'main' | 'content' | 'injectStyles' | 'navItems' | 'onNavigate' | 'activeTab'>) {
  const { theme } = useUiTheme();
  const lang = useSel((s) => s.lang);
  const [cmdOpen, setCmdOpen] = useState(false);

  const launchViewTour = useCallback(() => {
    startOnboardingTour(activeTab ?? 'menu', lang);
  }, [activeTab, lang]);

  const launchMenuTour = useCallback(() => {
    startOnboardingTour('menu', lang);
  }, [lang]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.acTheme = theme;
    }
  }, [theme]);

  // Auto-run Main Menu tour once on first visit; then auto-run each view's tour the first time the user enters it
  useEffect(() => {
    if (!sidebar) return;
    if (!hasSeenTour('menu')) {
      const t = window.setTimeout(() => {
        if (!hasSeenTour('menu')) startOnboardingTour('menu', lang);
      }, 750);
      return () => window.clearTimeout(t);
    }
    if (activeTab && !hasSeenTour(activeTab)) {
      const t = window.setTimeout(() => {
        if (!hasSeenTour(activeTab)) startOnboardingTour(activeTab, lang);
      }, 450);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [sidebar, activeTab, lang]);

  return (
    <MotionConfig reducedMotion="user">
      <UiTooltipProvider>
        <div className={sidebar ? 'ac-root ac-shell' : 'ac-root'} data-ac-theme={theme}>
          {injectStyles ? <style>{controlRoomCss}</style> : null}
          {sidebar ? (
            <>
              <WorkstationRail nav={sidebar} onOpenCommand={() => setCmdOpen(true)} onStartTour={launchViewTour} activeTab={activeTab} />
              <div className="ac-shell-main">
                {content ?? <ControlGrid main={main} />}
              </div>
            </>
          ) : (
            <>
              <ConnectionBar onOpenCommand={() => setCmdOpen(true)} />
              {header}
              {content ?? <ControlGrid main={main} />}
            </>
          )}
          <CommandPalette
            open={cmdOpen}
            onOpenChange={setCmdOpen}
            navItems={navItems}
            onNavigate={onNavigate}
            onStartTour={launchViewTour}
            onStartMenuTour={launchMenuTour}
          />
          <Toaster
            theme={theme}
            position="bottom-right"
            toastOptions={{
              style: {
                fontFamily: 'var(--mono)',
                fontSize: '12px',
                borderRadius: '8px',
              },
            }}
          />
        </div>
      </UiTooltipProvider>
    </MotionConfig>
  );
}

export function ControlRoom({
  store, client, header, sidebar, main, content, injectStyles = true, defaultTheme = 'light', navItems, onNavigate, activeTab,
}: ControlRoomProps) {
  return (
    <ThemeProvider defaultTheme={defaultTheme}>
      <AgentCityProvider store={store} client={client}>
        <ControlRoomShell
          header={header}
          sidebar={sidebar}
          main={main}
          content={content}
          injectStyles={injectStyles}
          navItems={navItems}
          onNavigate={onNavigate}
          activeTab={activeTab}
        />
      </AgentCityProvider>
    </ThemeProvider>
  );
}
