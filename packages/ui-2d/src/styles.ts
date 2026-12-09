/**
 * Tactile Instrumentation Design System (Braun / Teenage Engineering inspired).
 * Dual theme: Daylight Ceramic (default) & Nocturnal Anodized Graphite.
 * Zero generic SaaS gradients or dark-blue card defaults.
 */
export const controlRoomCss = `
/* ==========================================================================
   TOKENS — DAYLIGHT CERAMIC (DEFAULT) & NOCTURNAL ANODIZED GRAPHITE
   ========================================================================== */
.ac-root,
.ac-root[data-ac-theme="light"] {
  --bg: #E7E5DF;
  --bg-dot: rgba(20, 20, 19, 0.085);
  --panel: #F5F4F0;
  --panel2: #FFFFFF;
  --sunk: #DFDDD6;
  --sunk2: #D5D2CA;
  --line: #CBC7BD;
  --line2: #A7A296;
  --bevel: rgba(255, 255, 255, 0.85);
  --key-lip: #B8B3A7;
  --key-lip-signal: #B83600;
  --key-lip-ok: #0A5C36;
  --key-lip-err: #991B1B;

  --fg: #141413;
  --fg-strong: #0A0A09;
  --muted: #5F5C55;
  --muted2: #7F7B72;

  --signal: #FF4F00;
  --signal-hover: #E64500;
  --signal-soft: rgba(255, 79, 0, 0.11);
  --signal-fg: #FFFFFF;

  --amber: #C96A00;
  --amber-soft: rgba(201, 106, 0, 0.12);
  --cyan: #0B69A3;
  --cyan-soft: rgba(11, 105, 163, 0.10);
  --ok: #0E7C47;
  --ok-soft: rgba(14, 124, 71, 0.12);
  --err: #C92A2A;
  --err-soft: rgba(201, 42, 42, 0.11);
  --warn: #C96A00;
  --accent: #FF4F00;

  --code-fg: #5B21B6;
  --diff-bg: #FBFBF9;
  --diff-add: rgba(14, 124, 71, 0.11);
  --diff-del: rgba(201, 42, 42, 0.10);

  --map-bg: #EAE8E2;
  --map-grid: #D7D4CB;
  --map-road: #DDD9CE;
  --map-road-dash: #A6A195;
  --map-spoke: #D3CFC4;
  --map-plaza: #F5F4F0;
  --map-tower-fill: #E3E0D8;
  --map-tower-body: #242422;
  --map-label: #5F5C55;
  --map-station: #141413;
  --map-name-bg: #141413;
  --map-name-fg: #F5F4F0;
  --map-bubble-bg: #FFFFFF;
  --map-bubble-fg: #141413;

  --display: var(--font-space-grotesk), "Space Grotesk", system-ui, -apple-system, sans-serif;
  --sans: var(--font-jakarta), "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif;
  --mono: var(--font-jetbrains), "JetBrains Mono", ui-monospace, "Cascadia Code", Menlo, Consolas, monospace;

  --r: 10px;
  --r-sm: 6px;
  --shadow-panel: 0 1px 0 var(--bevel) inset, 0 2px 0 rgba(20, 20, 19, 0.06), 0 10px 24px -16px rgba(20, 20, 19, 0.22);
  --shadow-sunk: inset 0 1px 3px rgba(20, 20, 19, 0.10), 0 1px 0 rgba(255, 255, 255, 0.6);
  --shadow-dialog: 0 1px 0 var(--bevel) inset, 0 28px 64px -16px rgba(20, 20, 19, 0.35), 0 0 0 1px var(--line2);
  color-scheme: light;
}

.ac-root[data-ac-theme="dark"] {
  --bg: #111211;
  --bg-dot: rgba(242, 241, 236, 0.06);
  --panel: #181A18;
  --panel2: #202320;
  --sunk: #0D0E0D;
  --sunk2: #141614;
  --line: #2A2D29;
  --line2: #3D413B;
  --bevel: rgba(255, 255, 255, 0.06);
  --key-lip: #080908;
  --key-lip-signal: #9A2E00;
  --key-lip-ok: #0A4D2D;
  --key-lip-err: #7A1A1A;

  --fg: #EFECE6;
  --fg-strong: #FAF9F6;
  --muted: #93958D;
  --muted2: #6E716A;

  --signal: #FF5714;
  --signal-hover: #FF6B2E;
  --signal-soft: rgba(255, 87, 20, 0.14);
  --signal-fg: #FFFFFF;

  --amber: #F5A623;
  --amber-soft: rgba(245, 166, 35, 0.14);
  --cyan: #38BDF8;
  --cyan-soft: rgba(56, 189, 248, 0.12);
  --ok: #2AD17E;
  --ok-soft: rgba(42, 209, 126, 0.13);
  --err: #FF5A52;
  --err-soft: rgba(255, 90, 82, 0.14);
  --warn: #F5A623;
  --accent: #FF5714;

  --code-fg: #C4B5FD;
  --diff-bg: #0E100E;
  --diff-add: rgba(42, 209, 126, 0.12);
  --diff-del: rgba(255, 90, 82, 0.13);

  --map-bg: #0E100E;
  --map-grid: #1E211D;
  --map-road: #1D201C;
  --map-road-dash: #3F443D;
  --map-spoke: #1A1D19;
  --map-plaza: #181A18;
  --map-tower-fill: #141714;
  --map-tower-body: #2C302B;
  --map-label: #93958D;
  --map-station: #EFECE6;
  --map-name-bg: #111211;
  --map-name-fg: #EFECE6;
  --map-bubble-bg: #EFECE6;
  --map-bubble-fg: #111211;

  --shadow-panel: 0 1px 0 var(--bevel) inset, 0 2px 0 rgba(0, 0, 0, 0.45), 0 14px 32px -18px rgba(0, 0, 0, 0.8);
  --shadow-sunk: inset 0 2px 4px rgba(0, 0, 0, 0.45), 0 1px 0 rgba(255, 255, 255, 0.04);
  --shadow-dialog: 0 1px 0 var(--bevel) inset, 0 32px 80px -18px rgba(0, 0, 0, 0.92), 0 0 0 1px var(--line2);
  color-scheme: dark;
}

/* ==========================================================================
   BASE & CHASSIS TEXTURE
   ========================================================================== */
.ac-root {
  background-color: var(--bg);
  background-image: radial-gradient(var(--bg-dot) 1px, transparent 1px);
  background-size: 20px 20px;
  color: var(--fg);
  font: 400 13.5px/1.5 var(--sans);
  min-height: 100vh;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  transition: background-color 0.2s ease, color 0.2s ease;
}
.ac-root * { box-sizing: border-box; }
.ac-root h1, .ac-root h2, .ac-root h3, .ac-root p { margin: 0; }
.ac-root code, .ac-mono {
  font-family: var(--mono);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.ac-svg { display: inline-block; vertical-align: -0.15em; flex: none; }
.ac-small { font-size: 11.5px; }
.ac-muted { color: var(--muted); }
.ac-err { color: var(--err); }
.ac-ok-text { color: var(--ok); }
.ac-grow { flex: 1; }
.ac-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.ac-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ac-eyebrow {
  font: 600 10.5px/1.3 var(--mono);
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: var(--muted);
  margin: 0 0 6px;
}
.ac-display {
  font-family: var(--display);
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1.12;
  color: var(--fg-strong);
}
.ac-empty { padding: 14px 0; }

/* ==========================================================================
   INSTRUMENT TOP BAR (HEADER)
   ========================================================================== */
.ac-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 22px;
  border-bottom: 1px solid var(--line);
  background: var(--panel);
  box-shadow: 0 1px 0 var(--bevel) inset, 0 1px 0 rgba(0, 0, 0, 0.04);
  position: sticky;
  top: 0;
  z-index: 30;
  flex-wrap: wrap;
}
.ac-brand { display: flex; flex-direction: column; gap: 1px; }
.ac-brand-row { display: flex; align-items: center; gap: 8px; }
.ac-title {
  font-family: var(--display);
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.1;
  color: var(--fg-strong);
}
.ac-model-code {
  font: 600 10px/1 var(--mono);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 3px 6px;
  border-radius: 4px;
  background: var(--sunk);
  border: 1px solid var(--line);
  color: var(--muted);
}
.ac-tagline {
  font: 500 10.5px/1.2 var(--mono);
  color: var(--muted);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}
.ac-bar-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* Connection LED capsule */
.ac-conn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 11px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--sunk);
  box-shadow: var(--shadow-sunk);
  font: 600 11.5px/1 var(--mono);
  letter-spacing: 0.03em;
  color: var(--fg);
}
.ac-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--muted2);
  box-shadow: inset 0 1px 1px rgba(0, 0, 0, 0.35);
}
.ac-conn-open .ac-dot,
.ac-conn-demo .ac-dot {
  background: var(--ok);
  box-shadow: 0 0 0 2px var(--ok-soft), 0 0 8px var(--ok);
  animation: ac-ping 2.4s infinite;
}
.ac-conn-connecting .ac-dot {
  background: var(--warn);
  box-shadow: 0 0 0 2px var(--amber-soft);
}
.ac-conn-closed .ac-dot {
  background: var(--err);
  box-shadow: 0 0 0 2px var(--err-soft);
}

/* Theme rocker switch */
.ac-rocker {
  display: inline-flex;
  padding: 2px;
  border-radius: 7px;
  background: var(--sunk);
  border: 1px solid var(--line);
  box-shadow: var(--shadow-sunk);
  gap: 2px;
}
.ac-rocker-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--muted);
  padding: 4px 8px;
  border-radius: 5px;
  font: 600 11px/1 var(--mono);
  letter-spacing: 0.03em;
  cursor: pointer;
  transition: background 0.14s, color 0.14s, box-shadow 0.14s;
}
.ac-rocker-btn:hover { color: var(--fg); }
.ac-rocker-on {
  background: var(--panel2);
  color: var(--fg-strong);
  border-color: var(--line);
  box-shadow: 0 1px 0 var(--bevel) inset, 0 1px 2px rgba(0, 0, 0, 0.12);
}
.ac-rocker-on svg { color: var(--signal); }
@media (max-width: 720px) { .ac-rocker-txt { display: none; } }

/* Command palette keycap trigger */
.ac-cmd-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 9px;
  border-radius: var(--r-sm);
  border: 1px solid var(--line2);
  background: var(--panel2);
  color: var(--muted);
  font: 600 11.5px/1 var(--mono);
  cursor: pointer;
  box-shadow: 0 1px 0 var(--bevel) inset, 0 2px 0 var(--key-lip);
  transition: transform 0.1s, box-shadow 0.1s, color 0.15s;
}
.ac-cmd-trigger:hover { color: var(--fg-strong); border-color: var(--fg); }
.ac-cmd-trigger:active { transform: translateY(2px); box-shadow: 0 0 0 var(--key-lip); }

/* ==========================================================================
   INSTRUMENT DECK TABS
   ========================================================================== */
.ac-tabs {
  display: flex;
  gap: 4px;
  padding: 8px 22px;
  border-bottom: 1px solid var(--line);
  background: var(--sunk2);
  overflow-x: auto;
  align-items: center;
}
.ac-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background: transparent;
  color: var(--muted);
  border: 1px solid transparent;
  padding: 7px 13px;
  font: 600 12.5px/1 var(--sans);
  cursor: pointer;
  white-space: nowrap;
  border-radius: 7px;
  transition: color 0.15s, background 0.15s;
}
.ac-tab:hover { color: var(--fg-strong); background: rgba(128, 128, 128, 0.08); }
.ac-tab[aria-selected="true"] {
  color: var(--fg-strong);
  background: var(--panel2);
  border-color: var(--line2);
  box-shadow: 0 1px 0 var(--bevel) inset, 0 2px 0 var(--key-lip);
}
.ac-tab[aria-selected="true"]::after {
  content: "";
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: -1px;
  height: 2px;
  background: var(--signal);
  border-radius: 2px;
}
.ac-tab[aria-selected="true"] .ac-svg { color: var(--signal); }

/* ==========================================================================
   MODULAR RACK LAYOUT
   ========================================================================== */
.ac-grid {
  display: grid;
  grid-template-columns: minmax(250px, 300px) minmax(0, 1fr) minmax(290px, 360px);
  gap: 16px;
  padding: 18px 22px 44px;
  align-items: start;
  max-width: 1680px;
  margin: 0 auto;
}
.ac-grid-2 { grid-template-columns: minmax(0, 1fr) 400px; }
.ac-grid-diff { grid-template-columns: minmax(250px, 330px) minmax(0, 1fr); }
.ac-grid-map { grid-template-columns: minmax(0, 1fr) minmax(270px, 340px); }
@media (max-width: 1120px) {
  .ac-grid, .ac-grid-2, .ac-grid-diff, .ac-grid-map { grid-template-columns: 1fr; }
}
.ac-col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.ac-col-side { position: sticky; top: 76px; }
@media (max-width: 1120px) { .ac-col-side { position: static; } }
.ac-toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }

/* ==========================================================================
   INSTRUMENT FACEPLATE PANELS
   ========================================================================== */
.ac-panel {
  position: relative;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--r);
  padding: 16px 18px;
  box-shadow: var(--shadow-panel);
  min-width: 0;
}
.ac-panel h2 {
  font: 700 11px/1.3 var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: var(--muted);
  display: flex;
  align-items: center;
  gap: 7px;
}
.ac-panel-head {
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}
.ac-panel h2.ac-display,
.ac-settings h2.ac-display {
  font-family: var(--display);
  font-size: 26px;
  font-weight: 700;
  line-height: 1.12;
  text-transform: none;
  letter-spacing: -0.03em;
  color: var(--fg-strong);
}
.ac-panel-head h2 { flex: 1; }

/* Pills & Badges */
.ac-pill {
  font: 600 10.5px/1 var(--mono);
  padding: 4px 7px;
  border-radius: 5px;
  background: var(--sunk);
  border: 1px solid var(--line);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.ac-pill-on {
  color: #FFFFFF;
  background: var(--ok);
  border-color: var(--ok);
}
.ac-pill-signal {
  color: var(--signal-fg);
  background: var(--signal);
  border-color: var(--signal);
}

.ac-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.ac-item {
  padding: 9px 10px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: var(--sunk2);
  transition: background 0.14s, border-color 0.14s, transform 0.12s;
}
.ac-item[role="option"] { cursor: pointer; }
.ac-item[role="option"]:hover {
  background: var(--panel2);
  border-color: var(--line2);
}
.ac-sel {
  border-color: var(--signal) !important;
  background: var(--panel2) !important;
  box-shadow: 0 0 0 1px var(--signal-soft), inset 3px 0 0 var(--signal);
}

.ac-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: 600 10.5px/1 var(--mono);
  padding: 4px 7px;
  border-radius: 5px;
  border: 1px solid var(--line2);
  background: var(--sunk);
  color: var(--muted);
  white-space: nowrap;
  letter-spacing: 0.02em;
}
.ac-badge.ac-st-ok { color: var(--ok); border-color: var(--ok); background: var(--ok-soft); }
.ac-badge.ac-st-error { color: var(--err); border-color: var(--err); background: var(--err-soft); }
.ac-badge.ac-st-blocked,
.ac-badge.ac-st-running { color: var(--amber); border-color: var(--amber); background: var(--amber-soft); }
.ac-badge.ac-live { color: var(--ok); border-color: var(--ok); background: var(--ok-soft); }

.ac-tag {
  font: 600 11px/1 var(--mono);
  padding: 4px 7px;
  border-radius: 5px;
  background: var(--sunk);
  color: var(--fg);
  border: 1px solid var(--line);
}
.ac-chip {
  --c: var(--muted);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: 600 11.5px/1 var(--mono);
  padding: 5px 9px;
  border-radius: 5px;
  color: var(--c);
  background: color-mix(in srgb, var(--c) 12%, var(--panel2));
  border: 1px solid color-mix(in srgb, var(--c) 45%, var(--line));
}
.ac-target { color: var(--code-fg); word-break: break-all; }

/* ==========================================================================
   TACTILE HARDWARE BUTTONS, KEYCAPS & INPUTS
   ========================================================================== */
.ac-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background: var(--panel2);
  color: var(--fg-strong);
  border: 1px solid var(--line2);
  border-radius: 7px;
  padding: 7px 13px;
  font: 600 13px/1.2 var(--sans);
  cursor: pointer;
  box-shadow: 0 1px 0 var(--bevel) inset, 0 2px 0 var(--key-lip);
  transition: transform 0.08s ease, box-shadow 0.08s ease, background 0.14s, border-color 0.14s;
}
.ac-btn:hover:not(:disabled) {
  border-color: var(--fg);
  background: var(--panel2);
}
.ac-btn:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: 0 0 0 var(--key-lip);
}
.ac-btn:disabled { opacity: 0.45; cursor: not-allowed; box-shadow: none; }
.ac-btn-small { padding: 4px 9px; font-size: 12px; border-radius: 6px; }
.ac-btn-block { width: 100%; justify-content: center; margin-bottom: 10px; }
.ac-btn-ghost {
  background: transparent;
  box-shadow: none;
  border-color: var(--line);
  color: var(--muted);
}
.ac-btn-ghost:hover:not(:disabled) { color: var(--fg-strong); background: var(--sunk); }

.ac-btn-primary {
  background: var(--signal);
  border-color: var(--signal);
  color: var(--signal-fg);
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.25) inset, 0 2px 0 var(--key-lip-signal);
}
.ac-btn-primary:hover:not(:disabled) {
  background: var(--signal-hover);
  border-color: var(--signal-hover);
}
.ac-btn-primary:active:not(:disabled) { box-shadow: 0 0 0 var(--key-lip-signal); }

.ac-btn-danger,
.ac-deny {
  background: var(--err);
  border-color: var(--err);
  color: #FFFFFF;
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.2) inset, 0 2px 0 var(--key-lip-err);
}
.ac-deny:hover:not(:disabled),
.ac-btn-danger:hover:not(:disabled) { filter: brightness(1.08); }
.ac-deny:active:not(:disabled) { box-shadow: 0 0 0 var(--key-lip-err); }

.ac-allow {
  background: var(--ok);
  border-color: var(--ok);
  color: #FFFFFF;
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.22) inset, 0 2px 0 var(--key-lip-ok);
}
.ac-allow:hover:not(:disabled) { filter: brightness(1.08); }
.ac-allow:active:not(:disabled) { box-shadow: 0 0 0 var(--key-lip-ok); }

.ac-iconbtn {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: 1px solid var(--line);
  background: var(--sunk);
  color: var(--muted);
  cursor: pointer;
  transition: color 0.14s, border-color 0.14s, background 0.14s;
}
.ac-iconbtn:hover { color: var(--fg-strong); border-color: var(--line2); background: var(--panel2); }
.ac-linkbtn { background: none; border: 0; color: var(--fg); font: inherit; cursor: pointer; text-align: left; padding: 2px 0; }
.ac-linkbtn:hover:not(:disabled) strong { text-decoration: underline; }
.ac-rot { transform: rotate(90deg); transition: transform 0.16s ease; }

.ac-root kbd {
  font: 700 10.5px/1 var(--mono);
  padding: 2px 5px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.22);
}
.ac-cmd-trigger kbd {
  background: var(--sunk);
  border-color: var(--line2);
  color: var(--fg);
}
.ac-root :focus-visible {
  outline: 2px solid var(--signal);
  outline-offset: 2px;
  border-radius: 5px;
}

.ac-root select,
.ac-input {
  background: var(--sunk);
  color: var(--fg);
  border: 1px solid var(--line2);
  border-radius: 7px;
  padding: 6px 10px;
  font: 500 12.5px var(--sans);
  box-shadow: var(--shadow-sunk);
}
.ac-root select { cursor: pointer; font-family: var(--mono); font-size: 11.5px; font-weight: 600; }
.ac-input { width: 100%; }
.ac-input-sm { width: 84px; padding: 4px 8px; }

/* Tactile segmented rocker */
.ac-seg {
  display: inline-flex;
  padding: 3px;
  border-radius: 8px;
  background: var(--sunk);
  border: 1px solid var(--line);
  box-shadow: var(--shadow-sunk);
  gap: 2px;
}
.ac-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: transparent;
  border: 1px solid transparent;
  color: var(--muted);
  padding: 6px 12px;
  border-radius: 6px;
  font: 600 12.5px/1 var(--sans);
  cursor: pointer;
  transition: color 0.14s, background 0.14s;
}
.ac-seg-btn:hover { color: var(--fg-strong); }
.ac-seg-btn[aria-checked="true"] {
  background: var(--panel2);
  color: var(--fg-strong);
  border-color: var(--line2);
  box-shadow: 0 1px 0 var(--bevel) inset, 0 2px 0 var(--key-lip);
}
.ac-seg-lg .ac-seg-btn { padding: 7px 14px; font-size: 13px; }
.ac-seg-lg .ac-seg-btn[aria-checked="true"] .ac-svg { color: var(--signal); }

/* ==========================================================================
   TELEMETRY STRIP & SEGMENTED LED METER (SIGNATURE ELEMENT)
   ========================================================================== */
.ac-telemetry {
  margin-bottom: 12px;
  padding: 11px 12px;
  border-radius: 8px;
  background: var(--sunk);
  border: 1px solid var(--line);
  box-shadow: var(--shadow-sunk);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ac-tel-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.ac-tel-value {
  font-family: var(--display);
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.025em;
  color: var(--fg-strong);
  font-variant-numeric: tabular-nums;
}
.ac-tel-unit {
  font: 600 10.5px var(--mono);
  color: var(--muted);
  text-transform: uppercase;
  margin-left: 5px;
}
.ac-led-meter {
  display: grid;
  grid-template-columns: repeat(20, 1fr);
  gap: 3px;
  height: 10px;
}
.ac-led-seg {
  border-radius: 2px;
  background: var(--line);
  opacity: 0.45;
  transition: background 0.2s, opacity 0.2s, box-shadow 0.2s;
}
.ac-led-seg.ac-led-ok {
  background: var(--ok);
  opacity: 1;
  box-shadow: 0 0 5px var(--ok-soft);
}
.ac-led-seg.ac-led-warn {
  background: var(--amber);
  opacity: 1;
  box-shadow: 0 0 5px var(--amber-soft);
}
.ac-led-seg.ac-led-hot {
  background: var(--signal);
  opacity: 1;
  box-shadow: 0 0 6px var(--signal-soft);
}
.ac-tel-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font: 500 11px/1.3 var(--mono);
  color: var(--muted);
}

/* ==========================================================================
   SESSIONS & AGENTS
   ========================================================================== */
.ac-following {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ok);
  font: 600 11.5px var(--mono);
  margin-bottom: 10px;
  padding: 4px 8px;
  border-radius: 5px;
  background: var(--ok-soft);
  border: 1px solid color-mix(in srgb, var(--ok) 35%, transparent);
}
.ac-session { display: flex; align-items: center; gap: 10px; }
.ac-session-body { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
.ac-session-body strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--fg-strong); }
.ac-session-model { margin-top: 2px; display: inline-flex; }

/* Provider-coded model badge */
.ac-model-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 7px;
  border-radius: 5px;
  font: 600 10.5px/1 var(--mono);
  letter-spacing: 0.02em;
  background: var(--panel2);
  border: 1px solid var(--line);
  color: var(--fg-strong);
  width: fit-content;
  max-width: 100%;
  white-space: nowrap;
}
.ac-model-tok { color: var(--muted); font-weight: 500; }
.ac-prov-anthropic { border-color: rgba(217, 119, 87, 0.45); background: rgba(217, 119, 87, 0.09); }
.ac-prov-openai { border-color: rgba(16, 163, 127, 0.45); background: rgba(16, 163, 127, 0.09); }
.ac-prov-google { border-color: rgba(59, 130, 246, 0.45); background: rgba(59, 130, 246, 0.09); }
.ac-tool-dot {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 7px;
  background: var(--panel);
  border: 1px solid var(--line);
  color: var(--signal);
  flex: none;
}
.ac-live-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ok);
  box-shadow: 0 0 6px var(--ok);
  animation: ac-ping 2.4s infinite;
  flex: none;
}

.ac-agent { padding: 0; --c: var(--muted); }
.ac-agent-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  background: none;
  border: 0;
  color: inherit;
  font: inherit;
  text-align: left;
  padding: 8px 10px;
  cursor: pointer;
  border-radius: 8px;
}
.ac-agent-btn:hover { background: rgba(128, 128, 128, 0.06); }
.ac-agent-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
.ac-agent-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.ac-agent-doing { font-size: 12px; color: var(--c); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ac-agent-waiting { border-color: var(--amber); background: var(--amber-soft); }
.ac-agent-blocked { border-color: var(--err); background: var(--err-soft); }
.ac-avatar { flex: none; overflow: visible; }

/* avatar motion */
.ac-av-working .ac-av-body { animation: ac-bob 1.1s ease-in-out infinite; }
.ac-av-waiting .ac-av-ring { animation: ac-pulse 1.4s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
.ac-av-blocked .ac-av-ring { opacity: 0.9; }
.ac-av-idle .ac-av-eyes { animation: ac-blink 5s infinite; transform-box: fill-box; transform-origin: center; }

/* ==========================================================================
   FOCUS HERO STAGE
   ========================================================================== */
.ac-hero {
  --c: var(--signal);
  position: relative;
  overflow: hidden;
  border-top: 3px solid var(--signal);
}
.ac-hero-stage { display: flex; gap: 20px; align-items: center; position: relative; }
.ac-hero-avatar {
  display: grid;
  place-items: center;
  width: 132px;
  height: 142px;
  border-radius: 10px;
  background: var(--sunk);
  border: 1px solid var(--line2);
  box-shadow: var(--shadow-sunk);
  flex: none;
  position: relative;
}
.ac-hero-busy {
  border-color: var(--signal);
  box-shadow: var(--shadow-sunk), 0 0 0 2px var(--signal-soft);
}
.ac-hero-body { display: flex; flex-direction: column; gap: 8px; min-width: 0; flex: 1; }
.ac-hero-role { font: 600 13px var(--mono); color: var(--muted); margin-left: 8px; letter-spacing: 0; }
.ac-hero-doing { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 14px; word-break: break-word; }
.ac-hero-stats {
  display: flex;
  gap: 16px;
  list-style: none;
  margin: 4px 0 0;
  padding: 8px 12px;
  align-items: baseline;
  flex-wrap: wrap;
  background: var(--sunk);
  border: 1px solid var(--line);
  border-radius: 7px;
  box-shadow: var(--shadow-sunk);
}
.ac-hero-stats strong { font-family: var(--display); font-size: 19px; color: var(--fg-strong); font-variant-numeric: tabular-nums; }
.ac-crew { margin-top: 16px; padding-top: 14px; border-top: 1px dashed var(--line2); }
.ac-crew-list { display: flex; gap: 8px; flex-wrap: wrap; list-style: none; margin: 0; padding: 0; }
.ac-crew-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px 6px 6px;
  border-radius: 8px;
  background: var(--panel2);
  border: 1px solid var(--line);
  color: var(--fg);
  font: inherit;
  cursor: pointer;
  box-shadow: 0 2px 0 var(--key-lip);
  transition: transform 0.08s, box-shadow 0.08s, border-color 0.14s;
}
.ac-crew-btn:hover { border-color: var(--signal); }
.ac-crew-btn:active { transform: translateY(2px); box-shadow: 0 0 0 var(--key-lip); }
.ac-crew-btn span { display: flex; flex-direction: column; text-align: left; }
@media (max-width: 640px) { .ac-hero-stage { flex-direction: column; align-items: flex-start; } }

/* ==========================================================================
   CITY OVERVIEW
   ========================================================================== */
.ac-ov-grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
.ac-ov-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 13px;
  border-radius: 9px;
  background: var(--sunk2);
  border: 1px solid var(--line);
}
.ac-ov-wait {
  border-color: var(--amber);
  box-shadow: 0 0 0 3px var(--amber-soft);
}
.ac-ov-agents { display: flex; gap: 10px; flex-wrap: wrap; list-style: none; margin: 0; padding: 0; }
.ac-ov-agents li { display: flex; flex-direction: column; align-items: center; gap: 2px; }
.ac-ov-card .ac-svg { color: var(--signal); }

/* ==========================================================================
   INTENT MAP (PLAN TREE)
   ========================================================================== */
.ac-tree, .ac-tree ul { list-style: none; margin: 0; padding-left: 18px; position: relative; }
.ac-tree { padding-left: 0; }
.ac-tree ul::before { content: ""; position: absolute; left: 6px; top: 0; bottom: 10px; border-left: 1px dashed var(--line2); }
.ac-plan { padding: 3px 0; }
.ac-plan-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 8px; border-radius: 7px; }
.ac-plan-row:hover { background: var(--sunk2); }
.ac-plan-dot { width: 9px; height: 9px; border-radius: 50%; border: 2px solid var(--muted); flex: none; }
.ac-plan-label { flex: 1; min-width: 120px; }
.ac-plan-active > .ac-plan-row { background: var(--signal-soft); }
.ac-plan-active > .ac-plan-row .ac-plan-dot { border-color: var(--signal); background: var(--signal); animation: ac-ping 2s infinite; }
.ac-plan-active > .ac-plan-row .ac-plan-label { color: var(--fg-strong); font-weight: 700; }
.ac-plan-done > .ac-plan-row .ac-plan-dot { border-color: var(--ok); background: var(--ok); }
.ac-plan-done > .ac-plan-row .ac-plan-label { color: var(--muted); text-decoration: line-through; }
.ac-plan-pruned > .ac-plan-row .ac-plan-label { color: var(--muted2); text-decoration: line-through; }
.ac-plan-pruned > .ac-plan-row .ac-plan-dot { border-style: dashed; }
.ac-plan-failed > .ac-plan-row .ac-plan-label { color: var(--err); }
.ac-plan-failed > .ac-plan-row .ac-plan-dot { border-color: var(--err); }
.ac-conf { display: inline-flex; align-items: center; gap: 6px; }
.ac-conf meter { width: 58px; height: 7px; }
.ac-conf-low { color: var(--amber); }

/* ==========================================================================
   HARDWARE INTERLOCK APPROVAL GATE
   ========================================================================== */
.ac-gate {
  border: 2px solid var(--signal);
  background: var(--panel2);
  box-shadow: 0 0 0 4px var(--signal-soft), var(--shadow-panel);
  overflow: hidden;
}
.ac-gate::before {
  content: "";
  display: block;
  height: 6px;
  margin: -16px -18px 14px;
  background: repeating-linear-gradient(
    -45deg,
    var(--signal) 0 8px,
    transparent 8px 16px
  );
  opacity: 0.9;
}
.ac-gate h2 { color: var(--signal); margin-bottom: 12px; }
.ac-gate-eyebrow {
  display: flex;
  align-items: center;
  gap: 6px;
  font: 700 11px var(--mono);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--signal);
  margin-bottom: 6px;
}
.ac-gate-target {
  display: block;
  padding: 9px 11px;
  border-radius: 6px;
  background: var(--sunk);
  border: 1px solid var(--line2);
  box-shadow: var(--shadow-sunk);
  color: var(--fg-strong);
  font-weight: 600;
}
.ac-gate-actions { margin: 14px 0 8px; }
.ac-gate-actions .ac-btn { padding: 10px 16px; font-size: 14px; flex: 1; justify-content: center; }
.ac-gate-idle p { display: flex; align-items: center; gap: 6px; }
.ac-dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; margin: 0; }
.ac-dl dt { color: var(--muted); font: 600 11.5px var(--mono); text-transform: uppercase; letter-spacing: 0.05em; padding-top: 2px; }
.ac-dl dd { margin: 0; word-break: break-word; }

/* ==========================================================================
   REPLAY SCRUBBER
   ========================================================================== */
.ac-range-wrap { position: relative; padding-bottom: 12px; }
.ac-range-wrap input[type="range"] { width: 100%; accent-color: var(--signal); cursor: pointer; }
.ac-ticks { position: absolute; left: 8px; right: 8px; bottom: 0; height: 8px; pointer-events: none; }
.ac-tick { position: absolute; width: 3px; height: 8px; margin-left: -1px; border-radius: 1px; background: var(--signal); }
.ac-cp-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.ac-cp { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 10px; border-radius: 8px; background: var(--sunk2); border: 1px solid var(--line); }

/* ==========================================================================
   NARRATIVE TIMELINE
   ========================================================================== */
.ac-filters { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
.ac-filters label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: 600 10.5px var(--mono);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
}
.ac-filters select { font: 600 12px var(--sans); text-transform: none; letter-spacing: 0; }
.ac-turns { list-style: none; margin: 0; padding: 0 4px 0 0; display: flex; flex-direction: column; gap: 14px; max-height: 62vh; overflow: auto; }
.ac-turn { position: relative; padding-left: 16px; }
.ac-turn::before { content: ""; position: absolute; left: 14px; top: 34px; bottom: 4px; border-left: 2px solid var(--line); }
.ac-turn.ac-st-error::before { border-color: var(--err); }
.ac-turn-head { display: flex; align-items: center; gap: 10px; margin: 0 0 8px -16px; }
.ac-turn-title { font-family: var(--display); font-weight: 700; color: var(--fg-strong); }
.ac-entries { list-style: none; margin: 0; padding: 0 0 0 22px; display: flex; flex-direction: column; gap: 8px; }
.ac-entry {
  --c: var(--muted);
  position: relative;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--sunk2);
  border: 1px solid var(--line);
  border-left: 3px solid var(--c);
  animation: ac-in 0.28s ease-out both;
}
.ac-entry::before {
  content: "";
  position: absolute;
  left: -24px;
  top: 17px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--c);
  box-shadow: 0 0 0 3px var(--panel);
}
.ac-entry.ac-st-error { border-color: color-mix(in srgb, var(--err) 45%, var(--line)); border-left-color: var(--err); }
.ac-entry.ac-st-blocked { border-color: color-mix(in srgb, var(--amber) 45%, var(--line)); border-left-color: var(--amber); }
.ac-entry.ac-st-running { box-shadow: 0 0 0 1px color-mix(in srgb, var(--c) 40%, transparent); }
.ac-entry-main { display: flex; align-items: center; gap: 10px; }
.ac-entry-icon {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 7px;
  flex: none;
  color: var(--c);
  background: color-mix(in srgb, var(--c) 13%, var(--panel2));
  border: 1px solid color-mix(in srgb, var(--c) 30%, var(--line));
}
.ac-entry-text { flex: 1; min-width: 0; line-height: 1.4; }
.ac-entry-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
.ac-entry-summary { margin: 6px 0 0 40px; color: var(--muted); font-size: 12.5px; }
.ac-tech {
  margin: 10px 0 0 40px;
  padding: 10px 12px;
  border-radius: 7px;
  background: var(--sunk);
  border: 1px dashed var(--line2);
  font-size: 12px;
}
.ac-cp-marker {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: -2px 0 8px;
  padding: 0 0 8px;
  border-bottom: 1px dashed color-mix(in srgb, var(--signal) 45%, transparent);
  color: var(--signal);
}
.ac-cp-marker .ac-eyebrow { margin: 0; color: var(--signal); }

/* ==========================================================================
   2D RADAR MAP (THEME-ADAPTIVE)
   ========================================================================== */
.ac-map-frame {
  border-radius: 9px;
  overflow: hidden;
  border: 1px solid var(--line2);
  background: var(--map-bg);
  box-shadow: var(--shadow-sunk);
}
.ac-map-svg { display: block; width: 100%; height: auto; }
.ac-map-label { font: 600 14px var(--mono); fill: var(--map-label); letter-spacing: 0.08em; text-transform: uppercase; }
.ac-map-station { font: 700 14px var(--display); fill: var(--map-station); }
.ac-map-count { font: 800 14px var(--mono); fill: #FFFFFF; }
.ac-map-name { font: 700 12.5px var(--mono); fill: var(--map-name-fg); }
.ac-map-name-bg { fill: var(--map-name-bg); opacity: 0.92; stroke: var(--line2); }
.ac-map-sub { font: 500 11px var(--mono); fill: var(--map-label); }
.ac-bubble-text { font: 600 12.5px var(--mono); fill: var(--map-bubble-fg); }
.ac-map-agent { transition: transform 0.85s cubic-bezier(0.22, 1, 0.36, 1); cursor: pointer; outline: none; }
.ac-map-agent:focus-visible .ac-map-name-bg,
.ac-map-focus .ac-map-name-bg { stroke: var(--signal); stroke-width: 2.5; }
.ac-bubble { animation: ac-pop 0.25s ease-out both; }
.ac-radar path { animation: ac-spin 4s linear infinite; transform-box: fill-box; transform-origin: 0 100%; }
.ac-beacon { animation: ac-blinkfill 1s steps(2) infinite; }
.ac-station-busy rect:first-child { filter: drop-shadow(0 0 8px var(--signal-soft)); }
.ac-legend { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
.ac-legend li { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ac-map h3.ac-eyebrow { margin-top: 14px; }
.ac-map-compact .ac-legend,
.ac-map-compact h3 { display: none; }

/* ==========================================================================
   DIFF OBSERVATORY
   ========================================================================== */
.ac-file-path { display: block; word-break: break-all; color: var(--fg-strong); margin-bottom: 4px; font-weight: 600; }
.ac-add-text { color: var(--ok); font-weight: 600; }
.ac-del-text { color: var(--err); font-weight: 600; }
.ac-diff-file { margin-bottom: 10px; }
.ac-diff {
  font: 12px/1.6 var(--mono);
  border: 1px solid var(--line2);
  border-radius: 8px;
  overflow: auto;
  max-height: 68vh;
  background: var(--diff-bg);
}
.ac-dl-row { display: grid; grid-template-columns: 44px 44px 1fr; min-width: max-content; }
.ac-ln { color: var(--muted2); text-align: right; padding: 0 8px; user-select: none; border-right: 1px solid var(--line); }
.ac-diff-code { white-space: pre; padding: 0 12px; }
.ac-sign { display: inline-block; width: 14px; color: var(--muted); }
.ac-op-add { background: var(--diff-add); }
.ac-op-add .ac-sign { color: var(--ok); font-weight: 700; }
.ac-op-del { background: var(--diff-del); }
.ac-op-del .ac-sign { color: var(--err); font-weight: 700; }
.ac-op-none { background: repeating-linear-gradient(135deg, transparent 0 6px, rgba(128, 128, 128, 0.06) 6px 12px); }
.ac-diff-gap { padding: 4px 12px; color: var(--muted); background: var(--sunk); border-block: 1px dashed var(--line); font-size: 11px; }
.ac-split-row { display: grid; grid-template-columns: 1fr 1fr; min-width: 0; }
.ac-split-head {
  position: sticky;
  top: 0;
  background: var(--sunk);
  border-bottom: 1px solid var(--line);
  font: 700 10.5px var(--mono);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--muted);
}
.ac-split-head span { padding: 6px 12px; }
.ac-split-cell { display: grid; grid-template-columns: 44px 1fr; overflow: hidden; }
.ac-split-cell + .ac-split-cell { border-left: 1px solid var(--line); }
.ac-split-cell .ac-diff-code { overflow: hidden; text-overflow: ellipsis; }

/* ==========================================================================
   CALLOUTS, DIALOGS & COMMAND PALETTE (CMDK)
   ========================================================================== */
.ac-callout {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid var(--line2);
  background: var(--sunk2);
  margin: 8px 0;
}
.ac-callout-info { border-color: color-mix(in srgb, var(--cyan) 45%, var(--line)); background: var(--cyan-soft); }
.ac-callout-info > .ac-svg { color: var(--cyan); }
.ac-callout-warn { border-color: var(--amber); background: var(--amber-soft); color: var(--fg-strong); }
div.ac-callout[data-testid="diff-skipped"] { flex-direction: row; align-items: center; }

.ac-overlay {
  position: fixed;
  inset: 0;
  background: rgba(12, 12, 11, 0.62);
  backdrop-filter: blur(4px);
  display: grid;
  place-items: center;
  z-index: 60;
  padding: 20px;
  animation: ac-fade 0.16s ease-out;
}
.ac-dialog {
  width: min(560px, 100%);
  max-height: 90vh;
  overflow: auto;
  background: var(--panel);
  border: 1px solid var(--line2);
  border-top: 3px solid var(--signal);
  border-radius: 12px;
  padding: 22px;
  box-shadow: var(--shadow-dialog);
  display: flex;
  flex-direction: column;
  gap: 12px;
  animation: ac-pop 0.2s ease-out;
}
.ac-dialog-title { display: flex; align-items: center; gap: 10px; font-family: var(--display); font-size: 19px; font-weight: 700; color: var(--fg-strong); }
.ac-dialog-actions { justify-content: flex-end; margin-top: 4px; }
.ac-filelist { margin: 0; padding: 10px 14px 10px 30px; border-radius: 8px; background: var(--sunk); border: 1px solid var(--line); max-height: 200px; overflow: auto; }
.ac-field { display: flex; flex-direction: column; gap: 6px; color: var(--muted); }

/* Command Palette (cmdk) */
.ac-cmdk-box {
  width: min(540px, 100%);
  background: var(--panel);
  border: 1px solid var(--line2);
  border-top: 3px solid var(--signal);
  border-radius: 12px;
  box-shadow: var(--shadow-dialog);
  overflow: hidden;
}
.ac-cmdk-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--line);
  background: var(--panel2);
}
.ac-cmdk-input {
  flex: 1;
  border: 0;
  background: transparent;
  color: var(--fg-strong);
  font: 500 14px var(--sans);
  outline: none;
}
.ac-cmdk-input::placeholder { color: var(--muted2); }
.ac-cmdk-list { max-height: 340px; overflow-y: auto; padding: 8px; }
.ac-cmdk-empty { padding: 24px 12px; text-align: center; color: var(--muted); font: 500 12.5px var(--mono); }
[cmdk-group-heading] {
  font: 700 10px/1 var(--mono);
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--muted);
  padding: 8px 10px 6px;
}
.ac-cmdk-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 7px;
  cursor: pointer;
  color: var(--fg);
  font: 500 13px var(--sans);
  transition: background 0.1s;
}
.ac-cmdk-item[data-selected="true"] {
  background: var(--signal-soft);
  color: var(--fg-strong);
}
.ac-cmdk-item[data-selected="true"] svg { color: var(--signal); }
.ac-cmdk-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 14px;
  border-top: 1px solid var(--line);
  background: var(--sunk2);
  font: 600 10.5px var(--mono);
  color: var(--muted);
}

/* ==========================================================================
   SETTINGS, MEMORY, CARDS & FORMS
   ========================================================================== */
.ac-settings { padding: 22px; display: flex; flex-direction: column; gap: 18px; max-width: 1200px; margin: 0 auto; }
.ac-settings-intro { display: flex; flex-direction: column; gap: 8px; max-width: 760px; }
.ac-settings-intro .ac-display { display: flex; align-items: center; gap: 10px; }
.ac-settings-intro p { color: var(--muted); font-size: 14.5px; }
.ac-int-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
.ac-int-on { border-color: var(--ok); }
.ac-share { margin: 12px 0; padding: 10px 12px; border-radius: 8px; background: var(--sunk2); border: 1px solid var(--line); }

.ac-form { display: flex; flex-direction: column; gap: 10px; }
.ac-form label { display: flex; flex-direction: column; gap: 5px; color: var(--muted); font-weight: 500; }
.ac-form label.ac-check,
.ac-check { flex-direction: row; align-items: center; gap: 8px; color: var(--fg); display: flex; }
.ac-why { margin: 0; padding-left: 18px; color: var(--amber); font-size: 12.5px; }
.ac-help { font-size: 12px; margin: 4px 0; }
.ac-lesson { border: 1px solid var(--line); border-radius: 8px; margin-bottom: 8px; background: var(--sunk2); padding: 14px; }
.ac-quote { color: var(--code-fg); font-style: italic; }
.ac-lesson-text { margin: 0 0 8px; font-weight: 700; font-size: 14.5px; color: var(--fg-strong); }
.ac-lesson code,
.ac-pre { font-family: var(--mono); font-size: 12px; color: var(--code-fg); }
.ac-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 0; }
.ac-stat {
  background: var(--sunk);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 12px;
  box-shadow: var(--shadow-sunk);
}
.ac-stat dt { color: var(--muted); font: 600 11px var(--mono); text-transform: uppercase; letter-spacing: 0.06em; }
.ac-stat dd { margin: 4px 0 0; font-family: var(--display); font-size: 28px; font-weight: 700; letter-spacing: -0.03em; color: var(--fg-strong); font-variant-numeric: tabular-nums; }
.ac-pre { white-space: pre-wrap; word-break: break-word; background: var(--sunk); border: 1px solid var(--line); border-radius: 8px; padding: 10px; max-height: 260px; overflow: auto; }
.ac-card { padding: 12px; border-radius: 8px; background: var(--sunk2); border: 1px solid var(--line); }
.ac-card details { margin-top: 10px; }
.ac-card .ac-dl { margin-bottom: 12px; }
.ac-replay .ac-row { margin-bottom: 8px; }

/* Retro world frame */
.ac-world {
  border-radius: var(--r);
  overflow: hidden;
  border: 1px solid var(--line2);
  box-shadow: var(--shadow-panel);
  background: var(--sunk);
}

/* ==========================================================================
   RADIX UI + HARDWARE PRIMITIVES (INPUTS, SELECTS, CHECKBOX, FADER, PROGRESS)
   ========================================================================== */

/* Two-zone hardware input & textarea deck */
.ac-ui-field {
  display: flex;
  flex-direction: column;
  border-radius: 8px;
  border: 1px solid var(--line2);
  background: var(--panel2);
  overflow: hidden;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}
.ac-ui-field:focus-within {
  border-color: var(--signal);
  box-shadow: 0 0 0 3px var(--signal-soft);
}
.ac-ui-field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 5px 10px 4px;
  background: var(--sunk);
  border-bottom: 1px solid var(--line);
  font: 700 10px/1.2 var(--mono);
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--muted);
  cursor: pointer;
  user-select: none;
}
.ac-ui-field:focus-within .ac-ui-field-head {
  color: var(--fg-strong);
  background: color-mix(in srgb, var(--signal) 7%, var(--sunk));
}
.ac-ui-req {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--signal);
  flex: none;
}
.ac-ui-field-well {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  background: var(--panel2);
}
.ac-ui-field-ico {
  display: inline-flex;
  color: var(--muted);
  flex: none;
}
.ac-ui-field:focus-within .ac-ui-field-ico { color: var(--signal); }
.ac-ui-input,
.ac-ui-textarea {
  width: 100%;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--fg-strong);
  font: 500 13.5px/1.45 var(--sans);
  padding: 8px 0;
  min-width: 0;
}
.ac-ui-textarea { resize: vertical; min-height: 60px; }
.ac-ui-input::placeholder,
.ac-ui-textarea::placeholder { color: var(--muted2); }

/* Integrated hardware selector capsule (replaces generic stacked label + native select) */
.ac-ui-select-wrap {
  display: inline-flex;
  align-items: stretch;
  border-radius: 7px;
  border: 1px solid var(--line2);
  background: var(--panel2);
  box-shadow: 0 1px 0 var(--bevel) inset, 0 2px 0 var(--key-lip);
  overflow: hidden;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}
.ac-ui-select-wrap:focus-within {
  border-color: var(--signal);
  box-shadow: 0 0 0 3px var(--signal-soft);
}
.ac-ui-select-tag {
  display: inline-flex;
  align-items: center;
  padding: 0 9px;
  background: var(--sunk);
  border-right: 1px solid var(--line);
  font: 700 10px/1 var(--mono);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
  white-space: nowrap;
  user-select: none;
}
.ac-ui-select-inner {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-width: 0;
}
.ac-ui-select {
  appearance: none;
  -webkit-appearance: none;
  border: 0 !important;
  box-shadow: none !important;
  border-radius: 0 !important;
  background: transparent !important;
  color: var(--fg-strong) !important;
  font: 600 12px/1.2 var(--mono) !important;
  padding: 6px 28px 6px 10px !important;
  cursor: pointer;
  outline: none;
}
.ac-ui-select-compact .ac-ui-select { padding: 5px 24px 5px 9px !important; }
.ac-ui-select-ico {
  position: absolute;
  right: 7px;
  pointer-events: none;
  color: var(--muted);
}
.ac-ui-select-wrap:hover .ac-ui-select-ico,
.ac-ui-select-wrap:focus-within .ac-ui-select-ico { color: var(--signal); }

/* Radix UI Checkbox tactile keycap */
.ac-ui-check {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 8px 11px;
  border-radius: 8px;
  background: var(--sunk2);
  border: 1px solid var(--line);
  cursor: pointer;
  transition: border-color 0.14s, background 0.14s;
}
.ac-ui-check:hover { border-color: var(--line2); background: var(--panel2); }
.ac-ui-check-box {
  display: inline-grid;
  place-items: center;
  width: 19px;
  height: 19px;
  border-radius: 5px;
  border: 1.5px solid var(--line2);
  background: var(--panel2);
  color: var(--signal-fg);
  padding: 0;
  cursor: pointer;
  flex: none;
  box-shadow: 0 1px 0 var(--bevel) inset, 0 1.5px 0 var(--key-lip);
  transition: background 0.12s, border-color 0.12s, transform 0.08s;
}
.ac-ui-check-box[data-state="checked"] {
  background: var(--signal);
  border-color: var(--signal);
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.25) inset, 0 1.5px 0 var(--key-lip-signal);
}
.ac-ui-check-box:active { transform: translateY(1px); }
.ac-ui-check-ind { display: inline-flex; align-items: center; justify-content: center; }
.ac-ui-check-label {
  font: 600 13px/1.3 var(--sans);
  color: var(--fg-strong);
  cursor: pointer;
  user-select: none;
}

/* Radix UI Progress gauge (replaces native browser <meter>) */
.ac-ui-prog {
  position: relative;
  overflow: hidden;
  width: 68px;
  height: 7px;
  border-radius: 3px;
  background: var(--sunk);
  border: 1px solid var(--line);
  box-shadow: var(--shadow-sunk);
}
.ac-ui-prog-fill {
  width: 100%;
  height: 100%;
  background: var(--cyan);
  transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1);
}
.ac-ui-prog-low .ac-ui-prog-fill { background: var(--amber); }
.ac-ui-prog-ok .ac-ui-prog-fill { background: var(--ok); }

/* Precision linear hardware fader (replaces native browser <input type="range">) */
.ac-ui-fader {
  position: relative;
  height: 30px;
  display: flex;
  align-items: center;
  padding-bottom: 10px;
}
.ac-ui-fader-track {
  position: relative;
  width: 100%;
  height: 8px;
  border-radius: 4px;
  background: var(--sunk);
  border: 1px solid var(--line2);
  box-shadow: var(--shadow-sunk);
}
.ac-ui-fader-fill {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  border-radius: 3px 0 0 3px;
  background: var(--signal);
  opacity: 0.85;
}
.ac-ui-fader-cap {
  position: absolute;
  top: 50%;
  width: 18px;
  height: 22px;
  margin-left: -9px;
  transform: translateY(-50%);
  border-radius: 4px;
  background: var(--panel2);
  border: 1px solid var(--line2);
  box-shadow: 0 1px 0 var(--bevel) inset, 0 2px 0 var(--key-lip), 0 4px 10px rgba(0, 0, 0, 0.18);
  display: grid;
  place-items: center;
  pointer-events: none;
}
.ac-ui-fader-notch {
  width: 2px;
  height: 10px;
  border-radius: 1px;
  background: var(--signal);
}
.ac-ui-fader-native {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
  z-index: 2;
}
.ac-ui-fader:has(.ac-ui-fader-native:focus-visible) .ac-ui-fader-cap {
  outline: 2px solid var(--signal);
  outline-offset: 2px;
}

/* Radix UI Separator */
.ac-ui-sep {
  height: 1px;
  background: var(--line);
  margin: 8px 0;
  border: 0;
}

/* Radix UI Tooltip */
.ac-ui-tip {
  z-index: 80;
  padding: 5px 9px;
  border-radius: 6px;
  background: var(--fg-strong);
  color: var(--panel2);
  font: 600 11px/1.3 var(--mono);
  letter-spacing: 0.02em;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.28);
  animation: ac-pop 0.12s ease-out;
}
.ac-ui-tip-arrow { fill: var(--fg-strong); }

/* Radix UI Switch (Daylight / Nocturnal hardware toggle) */
.ac-theme-switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.ac-theme-ico-on { color: var(--signal); }
.ac-theme-label {
  font: 600 10.5px/1 var(--mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--muted);
}
.ac-ui-switch {
  position: relative;
  width: 34px;
  height: 19px;
  border-radius: 999px;
  border: 1px solid var(--line2);
  background: var(--sunk);
  box-shadow: var(--shadow-sunk);
  padding: 0;
  cursor: pointer;
  transition: background 0.16s ease, border-color 0.16s ease;
}
.ac-ui-switch[data-state="checked"] {
  background: var(--signal);
  border-color: var(--signal);
}
.ac-ui-switch-thumb {
  display: block;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: var(--panel2);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
  transform: translateX(2px);
  transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1);
}
.ac-ui-switch[data-state="checked"] .ac-ui-switch-thumb {
  transform: translateX(17px);
  background: #FFFFFF;
}

/* ==========================================================================
   FULL-BLEED WORKSTATION SHELL & LEFT NAVIGATION RAIL
   ========================================================================== */
.ac-shell {
  display: grid;
  grid-template-columns: 238px minmax(0, 1fr);
  min-height: 100vh;
  background-image: none;
  background-color: var(--bg);
}
.ac-shell-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  background: var(--bg);
}
.ac-tabpanel {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.ac-view-pad { padding: 18px 22px 36px; }

/* Left sidebar rail */
.ac-rail {
  position: sticky;
  top: 0;
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--panel);
  border-right: 1px solid var(--line);
  z-index: 30;
  overflow-y: auto;
}
.ac-rail-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 15px 16px 13px;
  border-bottom: 1px solid var(--line);
}
.ac-rail-status {
  padding: 10px 14px;
  border-bottom: 1px solid var(--line);
  background: var(--sunk2);
}
.ac-rail-status .ac-conn {
  width: 100%;
  justify-content: flex-start;
  padding: 6px 10px;
}
.ac-conn-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.ac-rail-nav {
  flex: 1;
  padding: 12px 10px;
  overflow-y: auto;
}
.ac-rail-tabs {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.ac-rail-group {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.ac-rail-heading {
  font: 700 9.5px/1 var(--mono);
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--muted2);
  padding: 0 10px 6px;
}
.ac-rail-tab {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  border: 1px solid transparent;
  background: transparent;
  color: var(--muted);
  padding: 8px 10px;
  border-radius: 7px;
  font: 600 13px/1.2 var(--sans);
  cursor: pointer;
  text-align: left;
  transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}
.ac-rail-tab:hover {
  color: var(--fg-strong);
  background: var(--sunk2);
}
.ac-rail-tab[aria-selected="true"] {
  color: var(--fg-strong);
  background: var(--panel2);
  border-color: var(--line);
  box-shadow: 0 1px 0 var(--bevel) inset, 0 1px 2px rgba(0, 0, 0, 0.06);
}
.ac-rail-tab[aria-selected="true"]::before {
  content: "";
  position: absolute;
  left: -1px;
  top: 6px;
  bottom: 6px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--signal);
}
.ac-rail-tab[aria-selected="true"] .ac-svg { color: var(--signal); }
.ac-rail-tab-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.ac-rail-dock {
  margin-top: auto;
  padding: 12px 12px 14px;
  border-top: 1px solid var(--line);
  background: var(--sunk2);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ac-cmd-full { width: 100%; justify-content: flex-start; padding: 7px 10px; }
.ac-rail-dock-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

/* ==========================================================================
   ARCHITECTURAL TELEMETRY DECK (RECHARTS + NUMBERFLOW)
   ========================================================================== */
.ac-workstation {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}
.ac-deck {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(280px, 1fr);
  background: var(--panel);
  border-bottom: 1px solid var(--line);
}
.ac-deck-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.ac-kpi {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  border-right: 1px solid var(--line);
  min-width: 0;
}
.ac-kpi:last-child { border-right: 0; }
.ac-kpi-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font: 700 9.5px/1.2 var(--mono);
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: var(--muted);
}
.ac-kpi-val {
  font-family: var(--display);
  font-size: 27px;
  font-weight: 700;
  letter-spacing: -0.035em;
  line-height: 1.05;
  color: var(--fg-strong);
  font-variant-numeric: tabular-nums;
}
.ac-kpi-denom {
  font-size: 16px;
  font-weight: 500;
  color: var(--muted2);
  margin-left: 2px;
}
.ac-kpi-sub {
  font: 500 11px/1.25 var(--mono);
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ac-deck-chart {
  display: flex;
  flex-direction: column;
  padding: 10px 16px 6px;
  border-left: 1px solid var(--line);
  background: var(--sunk2);
  min-width: 0;
}
.ac-deck-chart-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}
.ac-deck-chart-body {
  width: 100%;
  height: 78px;
  min-width: 0;
}
.ac-deck-chart-empty {
  height: 78px;
  display: grid;
  place-items: center;
  font: 500 11px var(--mono);
  color: var(--muted2);
}

/* ==========================================================================
   FULL-BLEED 3-PANE ARCHITECTURAL WORKSPACE (ZERO FLOATING CARDS)
   ========================================================================== */
.ac-split {
  display: grid;
  grid-template-columns: 278px minmax(0, 1fr) 338px;
  flex: 1;
  align-items: stretch;
  min-width: 0;
}
.ac-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.ac-pane-roster {
  background: var(--panel);
  border-right: 1px solid var(--line);
}
.ac-pane-stage {
  background: var(--bg);
  min-width: 0;
}
.ac-pane-inspector {
  background: var(--panel);
  border-left: 1px solid var(--line);
}

/* Flush architectural sections inside panes */
.ac-pane > .ac-panel {
  border: 0;
  border-radius: 0;
  box-shadow: none;
  background: transparent;
  border-bottom: 1px solid var(--line);
  padding: 16px 18px;
}
.ac-pane > .ac-panel:last-child { border-bottom: 0; }
.ac-pane-stage > .ac-panel { background: var(--panel); }
.ac-pane-stage > .ac-hero { border-top: 0; }
.ac-pane-inspector > .ac-gate {
  margin: 14px;
  border-radius: 10px;
  border: 2px solid var(--signal);
  background: var(--panel2);
  box-shadow: 0 0 0 4px var(--signal-soft), var(--shadow-panel);
}

.ac-stage-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 18px;
  background: var(--sunk2);
  border-bottom: 1px solid var(--line);
}

/* Responsive collapse */
@media (max-width: 1280px) {
  .ac-deck { grid-template-columns: 1fr; }
  .ac-deck-chart { border-left: 0; border-top: 1px solid var(--line); }
  .ac-split { grid-template-columns: 256px minmax(0, 1fr); }
  .ac-pane-inspector {
    grid-column: 1 / -1;
    border-left: 0;
    border-top: 1px solid var(--line);
  }
}
@media (max-width: 960px) {
  .ac-shell { grid-template-columns: 1fr; }
  .ac-rail {
    position: static;
    height: auto;
    border-right: 0;
    border-bottom: 1px solid var(--line);
  }
  .ac-rail-tabs { flex-direction: row; overflow-x: auto; gap: 6px; }
  .ac-rail-group { flex-direction: row; }
  .ac-rail-heading { display: none; }
  .ac-rail-tab { width: auto; white-space: nowrap; }
  .ac-rail-tab[aria-selected="true"]::before {
    left: 8px; right: 8px; top: auto; bottom: -1px; width: auto; height: 2px;
  }
  .ac-deck-kpis { grid-template-columns: repeat(2, 1fr); }
  .ac-kpi { border-bottom: 1px solid var(--line); }
  .ac-split, .ac-split-map { grid-template-columns: 1fr; }
  .ac-pane-roster { border-right: 0; border-bottom: 1px solid var(--line); }
}

/* ==========================================================================
   2D MAP: REACT FLOW INTERACTIVE AGENT TOPOLOGY
   ========================================================================== */
.ac-split-map {
  grid-template-columns: minmax(0, 1fr) 338px;
}
.ac-rf-wrap {
  width: 100%;
  height: max(500px, calc(100vh - 220px));
  border-radius: 9px;
  border: 1px solid var(--line2);
  background: var(--sunk);
  box-shadow: var(--shadow-sunk);
  overflow: hidden;
  position: relative;
}
.ac-map-compact .ac-rf-wrap { height: 340px; }

.ac-rf-node {
  background: var(--panel2);
  border: 1px solid var(--line2);
  border-radius: 8px;
  color: var(--fg);
  box-shadow: 0 1px 0 var(--bevel) inset, 0 4px 12px -6px rgba(0, 0, 0, 0.28);
  font-family: var(--sans);
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}
.ac-rf-handle {
  width: 7px !important;
  height: 7px !important;
  background: var(--panel2) !important;
  border: 1.5px solid var(--line2) !important;
}
.ac-rf-node-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font: 700 10px/1 var(--mono);
  letter-spacing: 0.08em;
  color: var(--muted);
}
.ac-rf-led {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--muted2);
  flex: none;
}
.ac-rf-led-ok { background: var(--ok); box-shadow: 0 0 6px var(--ok); }
.ac-rf-led-warn { background: var(--amber); box-shadow: 0 0 6px var(--amber); }
.ac-rf-led-err { background: var(--err); box-shadow: 0 0 6px var(--err); }
.ac-rf-led-signal { background: var(--signal); box-shadow: 0 0 8px var(--signal); }

/* Tower Hub node */
.ac-rf-tower {
  width: 230px;
  padding: 10px 12px;
  border-top: 3px solid var(--fg-strong);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ac-rf-tower-alert {
  border-color: var(--signal);
  border-top-color: var(--signal);
  box-shadow: 0 0 0 3px var(--signal-soft), 0 8px 20px -8px rgba(255, 79, 0, 0.35);
}
.ac-rf-node-code { flex: 1; }
.ac-rf-tower-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-family: var(--display);
  font-size: 14px;
  color: var(--fg-strong);
}
.ac-rf-node-meta {
  display: flex;
  justify-content: space-between;
  font: 600 10px/1 var(--mono);
  color: var(--muted);
  padding-top: 5px;
  border-top: 1px dashed var(--line);
}

/* Station Module node */
.ac-rf-station {
  width: 160px;
  padding: 9px 11px;
  border-left: 3px solid var(--line2);
}
.ac-rf-station-busy {
  border-left-color: var(--st-c, var(--signal));
  border-color: color-mix(in srgb, var(--st-c, var(--signal)) 55%, var(--line2));
}
.ac-rf-station-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ac-rf-station-ico {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 5px;
  background: var(--sunk);
  color: var(--st-c, var(--fg));
  border: 1px solid var(--line);
  flex: none;
}
.ac-rf-station-name {
  flex: 1;
  font: 700 12px/1.1 var(--display);
  color: var(--fg-strong);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ac-rf-idle-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--line2);
}

/* Agent Instrument node */
.ac-rf-agent {
  width: 204px;
  padding: 10px 11px;
  cursor: pointer;
  border-left: 3px solid var(--st-c, var(--signal));
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.ac-rf-agent:hover {
  border-color: var(--signal);
}
.ac-rf-agent-focus {
  border-color: var(--signal);
  box-shadow: 0 0 0 3px var(--signal-soft), 0 6px 16px -6px rgba(255, 79, 0, 0.35);
}
.ac-rf-agent-id {
  font-family: var(--display);
  font-size: 13px;
  color: var(--fg-strong);
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ac-rf-agent-doing {
  font: 500 11px/1.3 var(--mono);
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ac-rf-agent-sess {
  font: 600 9.5px/1 var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--muted2);
}

/* React Flow Controls & MiniMap hardware theming */
.ac-rf-wrap .react-flow__controls {
  border-radius: 7px;
  overflow: hidden;
  border: 1px solid var(--line2);
  box-shadow: var(--shadow-panel);
  background: var(--panel2);
}
.ac-rf-wrap .react-flow__controls-button {
  background: var(--panel2);
  border-bottom: 1px solid var(--line);
  color: var(--fg-strong);
  fill: var(--fg-strong);
}
.ac-rf-wrap .react-flow__controls-button:hover {
  background: var(--sunk2);
}
.ac-rf-wrap .react-flow__minimap {
  border-radius: 7px;
  border: 1px solid var(--line2);
  background: var(--panel);
  box-shadow: var(--shadow-panel);
}

/* ==========================================================================
   PUEBLO: HARDWARE FIELD MONITOR (CH-01)
   ========================================================================== */
.ac-field-wrap { padding: 16px 18px 24px; }
.ac-field-mon {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ac-field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.ac-field-code {
  font: 700 11px/1 var(--mono);
  letter-spacing: 0.1em;
  color: var(--fg-strong);
}
.ac-mon-screen {
  position: relative;
  border-radius: 10px;
  border: 2px solid var(--line2);
  background: #0F110F;
  box-shadow: inset 0 0 0 4px #181A18, var(--shadow-panel);
  overflow: hidden;
}
.ac-mon-canvas {
  width: 100%;
  height: 100%;
  transition: filter 0.25s ease;
}
/* Calibrated optical display filters for the retro canvas */
.ac-mon-amber .ac-mon-canvas {
  filter: grayscale(1) sepia(1) hue-rotate(-14deg) saturate(2.2) contrast(1.08) brightness(0.95);
}
.ac-mon-graphite .ac-mon-canvas {
  filter: grayscale(1) contrast(1.18) brightness(0.92);
}
.ac-mon-ceramic .ac-mon-canvas {
  filter: grayscale(1) sepia(0.28) brightness(1.08) contrast(0.96);
}
.ac-mon-classic .ac-mon-canvas {
  filter: none;
}

/* Subtle CRT scanline texture overlay */
.ac-mon-crt::after {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: repeating-linear-gradient(
    0deg,
    rgba(0, 0, 0, 0.14) 0px,
    rgba(0, 0, 0, 0.14) 1px,
    transparent 1px,
    transparent 3px
  );
  z-index: 4;
}

/* Corner HUD telemetry badges */
.ac-mon-hud-tl,
.ac-mon-hud-tr {
  position: absolute;
  top: 12px;
  z-index: 5;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 9px;
  border-radius: 5px;
  background: rgba(17, 18, 17, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #EFECE6;
  font: 700 10px/1 var(--mono);
  letter-spacing: 0.09em;
  backdrop-filter: blur(4px);
  pointer-events: none;
}
.ac-mon-hud-tl { left: 12px; }
.ac-mon-hud-tr { right: 12px; }
.ac-mon-lamp-ok {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #2AD17E;
  box-shadow: 0 0 8px #2AD17E;
}
.ac-mon-lamp-hot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #FF5714;
  box-shadow: 0 0 8px #FF5714;
  animation: ac-ping 1.6s infinite;
}
.ac-mon-hud-bl {
  position: absolute;
  left: 12px;
  bottom: 12px;
  z-index: 5;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 5px;
  background: rgba(17, 18, 17, 0.84);
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: #EFECE6;
  font: 700 10.5px/1 var(--mono);
  letter-spacing: 0.06em;
  backdrop-filter: blur(4px);
  pointer-events: none;
}

/* React Flow enhanced agent nodes */
.ac-rf-agent { width: 224px; }
.ac-rf-agent-metrics {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.ac-rf-agent-alert {
  border-color: var(--signal);
  box-shadow: 0 0 0 3px var(--signal-soft), 0 8px 20px -8px rgba(255, 79, 0, 0.4);
}
.ac-rf-node-actions {
  display: flex;
  gap: 6px;
  margin-top: 4px;
  padding-top: 6px;
  border-top: 1px dashed var(--line);
}
.ac-rf-node-actions .ac-btn { flex: 1; justify-content: center; padding: 3px 6px; font-size: 11px; }

/* Synchronized Agent Inspector */
.ac-insp-head {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.ac-insp-name {
  font-family: var(--display);
  font-size: 16px;
  color: var(--fg-strong);
}
.ac-insp-doing {
  margin-top: 8px;
  padding: 7px 10px;
  border-radius: 6px;
  background: var(--sunk);
  border: 1px solid var(--line);
  font: 500 11.5px/1.35 var(--mono);
  color: var(--fg);
  word-break: break-word;
}
.ac-insp-feed {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ac-insp-item {
  --c: var(--muted);
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--sunk2);
  border: 1px solid var(--line);
  border-left: 2.5px solid var(--c);
  font-size: 12px;
}
.ac-insp-ico {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 5px;
  color: var(--c);
  background: color-mix(in srgb, var(--c) 12%, var(--panel2));
  flex: none;
}
.ac-insp-txt {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.ac-insp-obj {
  font-size: 10.5px !important;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Live Activity Strip beneath Field Monitor */
.ac-ticker {
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--panel);
  border: 1px solid var(--line);
}
.ac-ticker-head {
  display: flex;
  align-items: center;
  gap: 7px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line);
  margin-bottom: 6px;
}
.ac-ticker-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.ac-ticker-row {
  --c: var(--muted);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px;
  border-radius: 6px;
  background: var(--sunk2);
  border: 1px solid var(--line);
  font-size: 12px;
  min-width: 0;
}
.ac-ticker-agent { color: var(--fg-strong); white-space: nowrap; }
.ac-ticker-verb { color: var(--muted); white-space: nowrap; }
.ac-ticker-obj {
  color: var(--code-fg);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

/* ==========================================================================
   AC-01 STUDIO 3D FULL-BLEED VIEWPORT, FLOATING GLASS HUD & MICRO-TAGS
   ========================================================================== */
.ac-studio-tab {
  position: relative;
  width: 100%;
  height: calc(100vh - 76px);
  min-height: 540px;
  overflow: hidden;
  padding: 0;
  margin: 0;
}
.ac-studio-full {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--sunk);
}
.ac-studio-full:fullscreen {
  width: 100vw;
  height: 100vh;
}
.ac-studio-embedded {
  position: relative;
  width: 100%;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--line2);
  background: var(--sunk);
}
.ac-studio-canvas-wrap {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  cursor: grab;
}
.ac-studio-canvas-wrap:active { cursor: grabbing; }

.ac-studio-hud-top {
  position: absolute;
  top: 14px;
  left: 14px;
  right: 14px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  pointer-events: none;
  z-index: 30;
}
.ac-studio-glass {
  pointer-events: auto;
  padding: 6px 10px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--panel) 84%, transparent);
  border: 1px solid var(--line2);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
  backdrop-filter: blur(12px);
}
.ac-studio-hud-bottom {
  position: absolute;
  left: 14px;
  bottom: 14px;
  width: min(440px, calc(100% - 28px));
  z-index: 30;
  pointer-events: auto;
}
.ac-studio-hud-bottom .ac-ticker {
  margin-top: 0;
  background: color-mix(in srgb, var(--panel) 86%, transparent);
  backdrop-filter: blur(12px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
}
.ac-studio-drawer {
  position: absolute;
  top: 72px;
  right: 14px;
  bottom: 14px;
  width: 340px;
  max-width: calc(100% - 28px);
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  background: color-mix(in srgb, var(--panel) 92%, transparent);
  border: 1px solid var(--line2);
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.22);
  backdrop-filter: blur(14px);
  z-index: 35;
  overflow: hidden;
}
.ac-studio-drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line);
}
.ac-studio-drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* Crisp fixed-pixel 3D micro-tags (never scale huge on zoom!) */
.ac-3d-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}
.ac-3d-micro-tower {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--panel) 86%, transparent);
  border: 1px solid var(--line2);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.18);
  font: 700 10px var(--mono);
  letter-spacing: 0.08em;
  color: var(--fg-strong);
  white-space: nowrap;
  pointer-events: none;
  backdrop-filter: blur(6px);
}
.ac-3d-micro-val {
  color: var(--signal);
  font-weight: 700;
}
.ac-3d-micro-station {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--panel) 80%, transparent);
  border: 1px solid var(--line);
  font: 600 9.5px var(--mono);
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--muted);
  white-space: nowrap;
  pointer-events: none;
  backdrop-filter: blur(4px);
}
.ac-3d-micro-station-on {
  color: var(--fg-strong);
  border-color: var(--line2);
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.15);
}
.ac-3d-micro-cnt {
  padding: 0 4px;
  border-radius: 999px;
  background: var(--signal);
  color: #fff;
  font-size: 9px;
  font-weight: 700;
}
.ac-3d-bot-pill {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 4px 8px;
  border-radius: 7px;
  background: color-mix(in srgb, var(--panel) 90%, transparent);
  border: 1px solid var(--line2);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.18);
  color: var(--fg);
  cursor: pointer;
  user-select: none;
  backdrop-filter: blur(8px);
  white-space: nowrap;
}
.ac-3d-bot-pill-open {
  padding: 6px 9px;
  min-width: 148px;
}
.ac-3d-bot-pill-focus {
  border-color: var(--signal);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--signal) 30%, transparent), 0 8px 20px rgba(0, 0, 0, 0.22);
}
.ac-3d-bot-pill-alert {
  border-color: var(--signal);
}
.ac-3d-bot-head {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 10.5px;
  color: var(--fg-strong);
}
.ac-3d-bot-model {
  margin-left: auto;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--sunk2);
  border: 1px solid var(--line);
  font: 600 9px var(--mono);
  color: var(--muted);
}
.ac-3d-bot-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 10px;
  color: var(--muted);
}
.ac-3d-bot-tok {
  font: 600 9.5px var(--mono);
  color: var(--fg-strong);
}
.ac-3d-agent-actions {
  display: flex;
  gap: 5px;
  margin-top: 2px;
  padding-top: 4px;
  border-top: 1px solid var(--line);
}

/* ==========================================================================
   MEMORY VIEW (KPI STRIP, PROJECT/TAG FILTERS & AGENT BRIEF PREVIEW)
   ========================================================================== */
.ac-mem-layout {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
}
.ac-mem-layout .ac-grid { padding: 0; }
.ac-mem-kpi-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
@media (max-width: 960px) {
  .ac-mem-kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.ac-mem-kpi {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--panel);
  border: 1px solid var(--line);
}
.ac-mem-kpi-hot {
  border-color: var(--signal);
  background: color-mix(in srgb, var(--signal) 6%, var(--panel));
}
.ac-mem-kpi-lbl {
  font: 700 10px var(--mono);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
}
.ac-mem-kpi-val {
  font-family: var(--display);
  font-size: 24px;
  font-weight: 700;
  color: var(--fg-strong);
  line-height: 1.1;
}
.ac-mem-head {
  justify-content: space-between;
  margin-bottom: 8px;
}
.ac-mem-head h2 { margin: 0; }
.ac-mem-filters {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 10px;
}
.ac-mem-brief-list {
  margin: 8px 0 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12.5px;
}
.ac-mem-brief-list li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--sunk2);
  border: 1px solid var(--line);
}

/* Live Budget progress bar in Telemetry Deck & Ecosystem 3-tier grid in Settings */
.ac-budget-bar {
  width: 100%;
  height: 4px;
  border-radius: 999px;
  background: var(--sunk2);
  overflow: hidden;
  margin-top: 4px;
}
.ac-budget-bar > span {
  display: block;
  height: 100%;
  border-radius: 999px;
  transition: width 0.25s ease;
}
.ac-eco-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 10px;
}
.ac-eco-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--sunk2);
  border: 1px solid var(--line);
}
.ac-eco-tiers {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12px;
  font-family: var(--mono);
  color: var(--fg-strong);
}

/* ==========================================================================
   AC-01 HARDWARE FIELD MANUAL TOUR SKIN (DRIVER.JS — LIGHT & DARK)
   ========================================================================== */
.driver-active .driver-overlay { pointer-events: none; }
.driver-active * { pointer-events: none; }
.driver-active .driver-active-element,
.driver-active .driver-active-element *,
.driver-popover,
.driver-popover * { pointer-events: auto; }
.driver-active-element {
  outline: 2px solid #F2541B !important;
  outline-offset: 4px;
  border-radius: 10px;
}
.driver-overlay {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 10000;
}
.driver-popover.ac-tour-popover {
  position: fixed;
  z-index: 1000000000;
  max-width: 410px;
  min-width: 300px;
  padding: 0;
  border-radius: 14px;
  background: rgba(246, 245, 240, 0.96);
  color: #161514;
  border: 1px solid #C8C4B8;
  box-shadow:
    0 24px 64px rgba(0, 0, 0, 0.28),
    0 0 0 1px rgba(255, 255, 255, 0.7) inset;
  font-family: var(--sans, system-ui, sans-serif);
  backdrop-filter: blur(16px);
  overflow: hidden;
  animation: ac-pop 0.18s cubic-bezier(0.2, 0.9, 0.2, 1);
}
html[data-ac-theme="dark"] .driver-popover.ac-tour-popover {
  background: rgba(20, 22, 27, 0.95);
  color: #F0EEE8;
  border-color: #323846;
  box-shadow:
    0 26px 70px rgba(0, 0, 0, 0.72),
    0 0 0 1px rgba(255, 255, 255, 0.06) inset;
}
.driver-popover.ac-tour-popover .ac-tour-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 40px 10px 16px;
  background: repeating-linear-gradient(
    -45deg,
    rgba(242, 84, 27, 0.04) 0 6px,
    transparent 6px 12px
  );
  border-bottom: 1px solid rgba(128, 128, 128, 0.18);
  font-family: var(--mono, monospace);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
}
.driver-popover.ac-tour-popover .ac-tour-code {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: #F2541B;
}
html[data-ac-theme="dark"] .driver-popover.ac-tour-popover .ac-tour-code {
  color: #FF6B35;
}
.driver-popover.ac-tour-popover .ac-tour-led {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #F2541B;
  box-shadow: 0 0 8px rgba(242, 84, 27, 0.75);
}
.driver-popover.ac-tour-popover .ac-tour-step-tag {
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(128, 128, 128, 0.12);
  color: inherit;
  opacity: 0.85;
}
.driver-popover.ac-tour-popover .ac-tour-rail {
  display: flex;
  gap: 4px;
  padding: 10px 16px 0;
}
.driver-popover.ac-tour-popover .ac-tour-seg {
  flex: 1;
  height: 4px;
  border-radius: 999px;
  background: rgba(128, 128, 128, 0.22);
  transition: background 0.2s ease, transform 0.2s ease;
}
.driver-popover.ac-tour-popover .ac-tour-seg-done {
  background: rgba(242, 84, 27, 0.55);
}
.driver-popover.ac-tour-popover .ac-tour-seg-cur {
  background: #F2541B;
  box-shadow: 0 0 8px rgba(242, 84, 27, 0.65);
}
.driver-popover.ac-tour-popover .driver-popover-title {
  font-family: var(--display, system-ui, sans-serif);
  font-size: 16.5px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.28;
  margin: 0;
  padding: 12px 18px 6px;
  color: inherit;
}
.driver-popover.ac-tour-popover .driver-popover-description {
  font-size: 13px;
  line-height: 1.58;
  margin: 0;
  padding: 0 18px 16px;
  color: #4E4B45;
}
html[data-ac-theme="dark"] .driver-popover.ac-tour-popover .driver-popover-description {
  color: #B4B8C4;
}
.driver-popover.ac-tour-popover .driver-popover-close-btn {
  position: absolute;
  top: 6px;
  right: 8px;
  width: 26px;
  height: 26px;
  border: 1px solid rgba(128, 128, 128, 0.2);
  border-radius: 7px;
  background: transparent;
  color: inherit;
  opacity: 0.7;
  cursor: pointer;
  font-size: 16px;
  line-height: 1;
  display: grid;
  place-items: center;
}
.driver-popover.ac-tour-popover .driver-popover-close-btn:hover {
  opacity: 1;
  border-color: #F2541B;
  color: #F2541B;
}
.driver-popover.ac-tour-popover .driver-popover-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 0;
  padding: 11px 16px 13px;
  background: rgba(128, 128, 128, 0.06);
  border-top: 1px solid rgba(128, 128, 128, 0.16);
}
.driver-popover.ac-tour-popover .driver-popover-progress-text {
  font-family: var(--mono, monospace);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  opacity: 0.65;
}
.driver-popover.ac-tour-popover .driver-popover-navigation-btns {
  display: flex;
  gap: 8px;
}
.driver-popover.ac-tour-popover .driver-popover-prev-btn,
.driver-popover.ac-tour-popover .driver-popover-next-btn {
  padding: 7px 14px;
  border-radius: 8px;
  font: 600 12px var(--sans, system-ui, sans-serif);
  cursor: pointer;
  text-shadow: none;
  transition: transform 0.12s ease, filter 0.15s ease;
}
.driver-popover.ac-tour-popover .driver-popover-prev-btn {
  border: 1px solid rgba(128, 128, 128, 0.3);
  background: rgba(128, 128, 128, 0.08);
  color: inherit;
}
.driver-popover.ac-tour-popover .driver-popover-prev-btn:hover {
  background: rgba(128, 128, 128, 0.16);
}
.driver-popover.ac-tour-popover .driver-popover-next-btn {
  border: 1px solid #D94511;
  background: linear-gradient(180deg, #FF642B 0%, #E84A12 100%);
  color: #FFFFFF;
  box-shadow:
    0 2px 0 rgba(120, 30, 0, 0.35),
    0 1px 0 rgba(255, 255, 255, 0.28) inset;
}
.driver-popover.ac-tour-popover .driver-popover-next-btn:hover {
  filter: brightness(1.06);
}
.driver-popover.ac-tour-popover .driver-popover-next-btn:active {
  transform: translateY(1px);
}
.driver-popover.ac-tour-popover .driver-popover-arrow {
  display: none;
}

/* ==========================================================================
   ANIMATIONS & REDUCED MOTION
   ========================================================================== */
@keyframes ac-ping {
  0% { box-shadow: 0 0 0 0 rgba(14, 124, 71, 0.5); }
  70% { box-shadow: 0 0 0 6px rgba(14, 124, 71, 0); }
  100% { box-shadow: 0 0 0 0 rgba(14, 124, 71, 0); }
}
@keyframes ac-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-2.5px); } }
@keyframes ac-pulse { 0%, 100% { opacity: 0.35; transform: scale(0.94); } 50% { opacity: 1; transform: scale(1.04); } }
@keyframes ac-blink { 0%, 94%, 100% { transform: scaleY(1); } 97% { transform: scaleY(0.1); } }
@keyframes ac-in { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }
@keyframes ac-pop { from { opacity: 0; transform: scale(0.96); } to { opacity: 1; transform: none; } }
@keyframes ac-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes ac-spin { to { transform: rotate(360deg); } }
@keyframes ac-blinkfill { 50% { opacity: 0.45; } }

@media (prefers-reduced-motion: reduce) {
  .ac-root *, .ac-root *::before, .ac-root *::after {
    animation: none !important;
    transition: none !important;
  }
}
`;
