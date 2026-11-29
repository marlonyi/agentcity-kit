import type { CSSProperties, ReactNode } from 'react';
import { BUILTIN_CITY_THEMES, CITY_QUALITIES, TIMES_OF_DAY, type Appearance } from '@agentcity/ui-core';
import { useCtx, useSel, useT } from '../context.js';

type ThemeSwatch = { sky: string; ground: string; road: string; a: string; b: string; c: string; water?: string; extra?: 'trees' | 'palms' | 'neon' | 'snow' };

/** Colours of the SVG thumbnails (mirror the palettes of @agentcity/city-3d; ui-2d does not load three.js). */
const SWATCH: Record<(typeof BUILTIN_CITY_THEMES)[number], ThemeSwatch> = {
  pueblo: { sky: '#8fb7cf', ground: '#86b46a', road: '#d9cdb3', a: '#f0d9c4', b: '#9c4f2e', c: '#d9534f', extra: 'trees' },
  neon: { sky: '#120c2a', ground: '#1d1a2c', road: '#29f0ff', a: '#3b3560', b: '#ff4fd8', c: '#29f0ff', extra: 'neon' },
  isla: { sky: '#7fd0e8', ground: '#7cc46a', road: '#efd9a0', a: '#f3e3c3', b: '#d9b56b', c: '#2fa7c9', water: '#2fa7c9', extra: 'palms' },
  invierno: { sky: '#c9d8e6', ground: '#eef3f7', road: '#b9c2cc', a: '#c96f4a', b: '#f7f9fc', c: '#c0392b', extra: 'snow' },
};

/** Tiny isometric-ish city: sky, ground, ring road, two houses and the theme's decoration. */
/** The few palette fields a pack theme may carry, used only to colour its thumbnail. */
export type ThumbPalette = { sky?: { day?: string }; ground?: { day?: string }; road?: { day?: string }; tower?: { a?: string; b?: string } };
const HEX = /^#[0-9a-f]{3,8}$/i;
const hex = (v: string | undefined, fallback: string): string => (v && HEX.test(v) ? v : fallback);

export function ThemeThumb({ id, palette }: { id: string; palette?: ThumbPalette }): ReactNode {
  const base = SWATCH[id as keyof typeof SWATCH] ?? SWATCH.pueblo;
  const s: ThemeSwatch = palette ? {
    ...base, extra: undefined,
    sky: hex(palette.sky?.day, base.sky), ground: hex(palette.ground?.day, base.ground), road: hex(palette.road?.day, base.road),
    b: hex(palette.tower?.a, base.b), c: hex(palette.tower?.b, base.c),
  } : base;
  return (
    <svg viewBox="0 0 120 72" width="120" height="72" aria-hidden focusable="false" style={{ display: 'block', borderRadius: 8 }}>
      <rect width="120" height="72" fill={s.sky} />
      {s.water ? <rect y="40" width="120" height="32" fill={s.water} /> : null}
      <ellipse cx="60" cy="54" rx={s.water ? 46 : 70} ry={s.water ? 14 : 22} fill={s.water ? '#efd9a0' : s.ground} />
      {s.water ? <ellipse cx="60" cy="53" rx="40" ry="11" fill={s.ground} /> : null}
      <ellipse cx="60" cy="54" rx="28" ry="8" fill="none" stroke={s.road} strokeWidth={s.extra === 'neon' ? 1.6 : 3} />
      <rect x="30" y="34" width="16" height="14" fill={s.a} /><polygon points="28,35 38,26 48,35" fill={s.b} />
      <rect x="74" y="32" width="14" height="16" fill={s.a} /><polygon points="72,33 81,24 90,33" fill={s.b} />
      <rect x="56" y="22" width="8" height="26" fill="#f4f1ea" /><rect x="56" y="30" width="8" height="5" fill={s.c} />
      {s.extra === 'trees' && [16, 100, 106].map((x) => <polygon key={x} points={`${x - 5},52 ${x},40 ${x + 5},52`} fill="#4f8a4a" />)}
      {s.extra === 'palms' && [20, 98].map((x) => (
        <g key={x}><rect x={x} y="40" width="2" height="12" fill="#9c7346" /><ellipse cx={x + 1} cy="40" rx="7" ry="2.5" fill="#3f9a45" /></g>
      ))}
      {s.extra === 'neon' && <>
        <rect x="74" y="38" width="14" height="1.5" fill={s.b} /><rect x="30" y="40" width="16" height="1.5" fill={s.c} />
        {[16, 104].map((x) => <circle key={x} cx={x} cy="40" r="3.5" fill={s.b} />)}
      </>}
      {s.extra === 'snow' && <>
        {[16, 100, 106].map((x) => <g key={x}><polygon points={`${x - 5},52 ${x},40 ${x + 5},52`} fill="#2f5e4a" /><polygon points={`${x - 2.5},46 ${x},40 ${x + 2.5},46`} fill="#f4f8fb" /></g>)}
        {[[10, 10], [40, 14], [70, 8], [96, 16], [110, 6], [24, 22]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" fill="#fff" />)}
      </>}
    </svg>
  );
}

const card = (on: boolean): CSSProperties => ({
  display: 'flex', flexDirection: 'column', gap: 6, padding: 6, borderRadius: 12, cursor: 'pointer', textAlign: 'left',
  background: on ? 'var(--panel2)' : 'var(--sunk)', color: 'var(--fg)', font: '600 13px var(--sans)',
  border: on ? '2px solid var(--cyan)' : '2px solid var(--line)',
});

/** Settings section "Appearance": city theme (with thumbnails), 3D quality and time of day. Writes ui-core state only. */
export function AppearancePanel(): ReactNode {
  const tr = useT();
  const { store } = useCtx();
  const theme = useSel((s) => s.cityTheme);
  const quality = useSel((s) => s.cityQuality);
  const time = useSel((s) => s.timeOfDay);
  const custom = useSel((s) => s.customThemes);
  const lang = useSel((s) => s.lang);
  const set = (a: Partial<Appearance>) => store.getState().setAppearance(a);
  return (
    <section className="ac-panel" aria-labelledby="ac-look-h" data-testid="appearance">
      <div className="ac-row ac-panel-head"><h2 id="ac-look-h">{tr('look.title')}</h2></div>
      <p className="ac-muted">{tr('look.intro')}</p>
      <h3 id="ac-look-theme" className="ac-eyebrow" style={{ marginTop: 10 }}>{tr('look.theme')}</h3>
      <div role="radiogroup" aria-labelledby="ac-look-theme" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(136px, 1fr))', gap: 10 }}>
        {BUILTIN_CITY_THEMES.map((id) => (
          <button key={id} type="button" role="radio" aria-checked={theme === id} style={card(theme === id)} onClick={() => set({ cityTheme: id })}
            title={tr(`look.theme.${id}.desc`)} data-theme-id={id}>
            <ThemeThumb id={id} />
            <span>{tr(`look.theme.${id}`)}</span>
            <span className="ac-muted ac-small" style={{ fontWeight: 400 }}>{tr(`look.theme.${id}.desc`)}</span>
          </button>
        ))}
        {custom.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={theme === c.id} style={card(theme === c.id)} onClick={() => set({ cityTheme: c.id })}
            title={tr('look.theme.pack')} data-theme-id={c.id}>
            <ThemeThumb id={c.id} palette={c.palette as ThumbPalette | undefined} />
            <span>{c.name[lang] ?? c.name.en}</span>
            <span className="ac-muted ac-small" style={{ fontWeight: 400 }}>{tr('look.theme.pack')}</span>
          </button>
        ))}
      </div>
      <div className="ac-row" style={{ flexWrap: 'wrap', gap: 24, marginTop: 14, alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span id="ac-look-q" className="ac-eyebrow">{tr('look.quality')}</span>
          <div role="radiogroup" aria-labelledby="ac-look-q" aria-describedby="ac-look-q-hint" className="ac-seg" style={{ alignSelf: 'flex-start' }}>
            {CITY_QUALITIES.map((q) => (
              <button key={q} type="button" role="radio" aria-checked={quality === q} className="ac-seg-btn" onClick={() => set({ cityQuality: q })}>{tr(`look.quality.${q}`)}</button>
            ))}
          </div>
          <p id="ac-look-q-hint" className="ac-muted ac-small" style={{ maxWidth: 420 }}>{tr('look.quality.hint')}</p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span id="ac-look-t" className="ac-eyebrow">{tr('look.time')}</span>
          <div role="radiogroup" aria-labelledby="ac-look-t" className="ac-seg" style={{ alignSelf: 'flex-start' }}>
            {TIMES_OF_DAY.map((v) => (
              <button key={v} type="button" role="radio" aria-checked={time === v} className="ac-seg-btn" onClick={() => set({ timeOfDay: v })}>{tr(`look.time.${v}`)}</button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
