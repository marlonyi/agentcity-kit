import type { CSSProperties, ReactNode } from 'react';
import { Moon, SlidersHorizontal, Sun } from 'lucide-react';
import { BUILTIN_CITY_THEMES } from '@agent-city/ui-core';
import { useSel, useT } from '../context.js';
import { useUiTheme, type UiTheme } from '../theme.js';

type ThemeSwatch = { sky: string; ground: string; road: string; a: string; b: string; c: string; water?: string; extra?: 'trees' | 'palms' | 'neon' | 'snow' };

const SWATCH: Record<(typeof BUILTIN_CITY_THEMES)[number], ThemeSwatch> = {
  pueblo: { sky: '#8fb7cf', ground: '#86b46a', road: '#d9cdb3', a: '#f0d9c4', b: '#9c4f2e', c: '#d9534f', extra: 'trees' },
  neon: { sky: '#120c2a', ground: '#1d1a2c', road: '#29f0ff', a: '#3b3560', b: '#ff4fd8', c: '#29f0ff', extra: 'neon' },
  isla: { sky: '#7fd0e8', ground: '#7cc46a', road: '#efd9a0', a: '#f3e3c3', b: '#d9b56b', c: '#2fa7c9', water: '#2fa7c9', extra: 'palms' },
  invierno: { sky: '#c9d8e6', ground: '#eef3f7', road: '#b9c2cc', a: '#c96f4a', b: '#f7f9fc', c: '#c0392b', extra: 'snow' },
};

export type ThumbPalette = { sky?: { day?: string }; ground?: { day?: string }; road?: { day?: string }; tower?: { a?: string; b?: string } };
const HEX = /^#[0-9a-f]{3,8}$/i;
const hex = (v: string | undefined, fallback: string): string => (v && HEX.test(v) ? v : fallback);

/** Kept exported for API compatibility. */
export function ThemeThumb({ id, palette }: { id: string; palette?: ThumbPalette }): ReactNode {
  const base = SWATCH[id as keyof typeof SWATCH] ?? SWATCH.pueblo;
  const s: ThemeSwatch = palette ? {
    ...base, extra: undefined,
    sky: hex(palette.sky?.day, base.sky), ground: hex(palette.ground?.day, base.ground), road: hex(palette.road?.day, base.road),
    b: hex(palette.tower?.a, base.b), c: hex(palette.tower?.b, base.c),
  } : base;
  return (
    <svg viewBox="0 0 120 72" width="120" height="72" aria-hidden focusable="false" style={{ display: 'block', borderRadius: 6 }}>
      <rect width="120" height="72" fill={s.sky} />
      <ellipse cx="60" cy="54" rx="70" ry="22" fill={s.ground} />
      <ellipse cx="60" cy="54" rx="28" ry="8" fill="none" stroke={s.road} strokeWidth="2.5" />
      <rect x="30" y="34" width="16" height="14" fill={s.a} /><polygon points="28,35 38,26 48,35" fill={s.b} />
      <rect x="74" y="32" width="14" height="16" fill={s.a} /><polygon points="72,33 81,24 90,33" fill={s.b} />
      <rect x="56" y="22" width="8" height="26" fill="#f4f1ea" /><rect x="56" y="30" width="8" height="5" fill={s.c} />
    </svg>
  );
}

const cardStyle = (on: boolean): CSSProperties => ({
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: 10,
  borderRadius: 9,
  cursor: 'pointer',
  textAlign: 'left',
  background: on ? 'var(--panel2)' : 'var(--sunk2)',
  color: 'var(--fg)',
  font: '600 13px var(--sans)',
  border: on ? '2px solid var(--signal)' : '1px solid var(--line)',
  boxShadow: on ? '0 0 0 3px var(--signal-soft)' : 'none',
});

/** Live Appearance controls: Console & Studio 3D theme (Daylight Ceramic / Nocturnal Graphite). */
export function AppearancePanel(): ReactNode {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const { theme, setTheme } = useUiTheme();

  const chassisOptions: { id: UiTheme; label: string; desc: string; bg: string; panel: string; fg: string; icon: ReactNode }[] = [
    {
      id: 'light',
      label: lang === 'es' ? 'Claro Cerámico' : 'Daylight Ceramic',
      desc: lang === 'es' ? 'Aluminio anodizado y Estudio 3D diurno' : 'Anodized ceramic & daylight 3D Studio',
      bg: '#E7E5DF',
      panel: '#F5F4F0',
      fg: '#141413',
      icon: <Sun size={14} />,
    },
    {
      id: 'dark',
      label: lang === 'es' ? 'Oscuro Grafito' : 'Nocturnal Graphite',
      desc: lang === 'es' ? 'Grafito mate y Estudio 3D nocturno' : 'Matte graphite & nocturnal 3D Studio',
      bg: '#111211',
      panel: '#1C1E1C',
      fg: '#EFECE6',
      icon: <Moon size={14} />,
    },
  ];

  return (
    <section className="ac-panel" aria-labelledby="ac-look-h" data-testid="appearance">
      <div className="ac-row ac-panel-head">
        <h2 id="ac-look-h"><SlidersHorizontal size={14} className="ac-svg" /> {tr('look.title')}</h2>
        <span className="ac-pill">AC-01 // LIVE</span>
      </div>

      <h3 id="ac-look-chassis" className="ac-eyebrow">
        {lang === 'es' ? 'Chasis de la consola y Estudio 3D' : 'Console chassis & 3D Studio theme'}
      </h3>
      <div
        role="radiogroup"
        aria-labelledby="ac-look-chassis"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}
      >
        {chassisOptions.map((opt) => (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={theme === opt.id}
            style={cardStyle(theme === opt.id)}
            onClick={() => setTheme(opt.id)}
          >
            <div
              style={{
                height: 44,
                borderRadius: 6,
                background: opt.bg,
                border: '1px solid rgba(128,128,128,0.25)',
                padding: 6,
                display: 'flex',
                gap: 6,
                alignItems: 'center',
              }}
            >
              <span style={{ width: 14, height: '100%', borderRadius: 3, background: opt.panel, border: '1px solid rgba(128,128,128,0.2)' }} />
              <span style={{ flex: 1, height: '100%', borderRadius: 3, background: opt.panel, display: 'flex', alignItems: 'center', padding: '0 8px', gap: 6 }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#FF4F00' }} />
                <span style={{ height: 5, width: '55%', borderRadius: 2, background: opt.fg, opacity: 0.7 }} />
              </span>
            </div>
            <div className="ac-row" style={{ gap: 6 }}>
              {opt.icon}
              <span>{opt.label}</span>
            </div>
            <span className="ac-muted ac-small" style={{ fontWeight: 400 }}>{opt.desc}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
