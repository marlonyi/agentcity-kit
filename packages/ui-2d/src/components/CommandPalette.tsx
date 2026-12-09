import { useEffect } from 'react';
import { Command } from 'cmdk';
import { HelpCircle, Moon, Pause, Play, Search, Sun } from 'lucide-react';
import { selectSelectedSession, sessionLabel, sessionsOf } from '@agent-city/ui-core';
import { useActions, useCtx, useSel, useT } from '../context.js';
import { useUiTheme } from '../theme.js';
import { Icon, ToolIcon, type UiIconName } from './icons.js';

export type CommandNavItem = {
  id: string;
  label: string;
  icon: UiIconName;
};

export type CommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  navItems?: CommandNavItem[];
  onNavigate?: (id: string) => void;
  onStartTour?: () => void;
  onStartMenuTour?: () => void;
};

/** Keyboard-first hardware command palette (⌘K / Ctrl+K) powered by cmdk. */
export function CommandPalette({ open, onOpenChange, navItems, onNavigate, onStartTour, onStartMenuTour }: CommandPaletteProps) {
  const tr = useT();
  const { store } = useCtx();
  const { control } = useActions();
  const { theme, toggleTheme } = useUiTheme();
  const lang = useSel((s) => s.lang);
  const mode = useSel((s) => s.viewMode);
  const sessions = useSel(sessionsOf);
  const selected = useSel(selectSelectedSession);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      } else if (open && e.key === 'Escape') {
        e.preventDefault();
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  if (!open) return null;

  const run = (fn: () => void) => {
    fn();
    onOpenChange(false);
  };

  return (
    <div
      className="ac-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      }}
    >
      <Command className="ac-cmdk-box" label="AgentCity Command Palette">
        <div className="ac-cmdk-head">
          <Search size={15} className="ac-muted" aria-hidden="true" />
          <Command.Input
            autoFocus
            className="ac-cmdk-input"
            placeholder={lang === 'es' ? 'Buscar vistas, sesiones o comandos…' : 'Search views, sessions, or commands…'}
          />
          <kbd>ESC</kbd>
        </div>

        <Command.List className="ac-cmdk-list">
          <Command.Empty className="ac-cmdk-empty">
            {lang === 'es' ? 'Sin resultados' : 'No matching commands'}
          </Command.Empty>

          {navItems && navItems.length > 0 && onNavigate ? (
            <Command.Group heading={lang === 'es' ? 'Módulos' : 'Modules'}>
              {navItems.map((item) => (
                <Command.Item
                  key={item.id}
                  value={`${item.label} ${item.id}`}
                  className="ac-cmdk-item"
                  onSelect={() => run(() => onNavigate(item.id))}
                >
                  <Icon name={item.icon} size={15} />
                  <span>{item.label}</span>
                </Command.Item>
              ))}
            </Command.Group>
          ) : null}

          <Command.Group heading={lang === 'es' ? 'Controles' : 'Controls'}>
            <Command.Item
              className="ac-cmdk-item"
              onSelect={() => run(() => store.getState().setViewMode(mode === 'focus' ? 'city' : 'focus'))}
            >
              <Icon name={mode === 'focus' ? 'city' : 'focus'} size={15} />
              <span>
                {mode === 'focus'
                  ? (lang === 'es' ? `Cambiar a modo ${tr('mode.city')}` : `Switch to ${tr('mode.city')} mode`)
                  : (lang === 'es' ? `Cambiar a modo ${tr('mode.focus')}` : `Switch to ${tr('mode.focus')} mode`)}
              </span>
            </Command.Item>

            <Command.Item className="ac-cmdk-item" onSelect={() => run(toggleTheme)}>
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
              <span>
                {theme === 'light'
                  ? (lang === 'es' ? 'Cambiar a tema Oscuro (Grafito)' : 'Switch to Nocturnal Graphite theme')
                  : (lang === 'es' ? 'Cambiar a tema Claro (Cerámica)' : 'Switch to Daylight Ceramic theme')}
              </span>
            </Command.Item>

            <Command.Item
              className="ac-cmdk-item"
              onSelect={() => run(() => store.getState().setLang(lang === 'es' ? 'en' : 'es'))}
            >
              <Icon name="gear" size={15} />
              <span>{lang === 'es' ? 'Switch language to English (EN)' : 'Cambiar idioma a Español (ES)'}</span>
            </Command.Item>

            {onStartTour ? (
              <Command.Item className="ac-cmdk-item" onSelect={() => run(onStartTour)}>
                <HelpCircle size={15} />
                <span>{lang === 'es' ? 'Tutorial detallado de esta vista' : 'Detailed tour of this view'}</span>
              </Command.Item>
            ) : null}

            {onStartMenuTour ? (
              <Command.Item className="ac-cmdk-item" onSelect={() => run(onStartMenuTour)}>
                <HelpCircle size={15} />
                <span>{lang === 'es' ? 'Tutorial del menú principal' : 'Main menu tutorial'}</span>
              </Command.Item>
            ) : null}

            {selected && !selected.endedAt && !selected.peer ? (
              <Command.Item
                className="ac-cmdk-item"
                onSelect={() => run(() => void control(selected.id, { type: selected.paused ? 'resume' : 'pause' }))}
              >
                {selected.paused ? <Play size={15} /> : <Pause size={15} />}
                <span>{selected.paused ? tr('control.resume') : tr('control.pause')} ({sessionLabel(selected)})</span>
              </Command.Item>
            ) : null}
          </Command.Group>

          {sessions.length > 0 ? (
            <Command.Group heading={tr('sessions.title')}>
              {sessions.map((s) => (
                <Command.Item
                  key={s.id}
                  value={`${sessionLabel(s)} ${s.tool} ${s.id}`}
                  className="ac-cmdk-item"
                  onSelect={() => run(() => store.getState().selectSession(s.id))}
                >
                  <ToolIcon tool={s.tool} size={15} />
                  <span>{sessionLabel(s)}</span>
                  <span className="ac-grow" />
                  <span className="ac-mono ac-small ac-muted">{s.tool}</span>
                </Command.Item>
              ))}
            </Command.Group>
          ) : null}
        </Command.List>

        <div className="ac-cmdk-foot">
          <span>AC-01 // COMMAND DECK</span>
          <span>↑↓ · ENTER · ESC</span>
        </div>
      </Command>
    </div>
  );
}
