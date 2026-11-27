/**
 * "Night control room" theme. Ink-blue room, sodium-amber signal lamps (approvals, attention) and radar cyan (live,
 * focus). Category colours match the 3D city stations. Text colours meet WCAG AA on every panel background.
 */
export const controlRoomCss = `
.ac-root{
  --bg:#0a0f1f;--panel:#121a33;--panel2:#17213f;--sunk:#0d1429;--line:#25335c;--line2:#33467a;
  --fg:#e8ecf8;--muted:#a3aecb;--amber:#f5b84a;--amber-soft:rgba(245,184,74,.14);--cyan:#6fd3ff;--cyan-soft:rgba(111,211,255,.12);
  --ok:#5fd39a;--err:#ff8b7e;--warn:#f5b84a;--accent:#6fd3ff;
  --sans:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;
  --mono:ui-monospace,"Cascadia Code","SF Mono",Menlo,Consolas,monospace;
  --r:14px;--shadow:0 1px 0 rgba(255,255,255,.04) inset,0 14px 34px -18px rgba(0,0,0,.8),0 2px 6px -2px rgba(0,0,0,.5);
  background:radial-gradient(1200px 600px at 70% -10%,#16234a 0%,transparent 60%),radial-gradient(900px 500px at -10% 110%,#131c3d 0%,transparent 55%),var(--bg);
  color:var(--fg);font:14px/1.5 var(--sans);min-height:100vh;-webkit-font-smoothing:antialiased}
.ac-root *{box-sizing:border-box}
.ac-root h1,.ac-root h2,.ac-root h3,.ac-root p{margin:0}
.ac-root code,.ac-mono{font-family:var(--mono);font-size:12.5px}
.ac-svg{display:inline-block;vertical-align:-.18em;flex:none}
.ac-small{font-size:12px}
.ac-muted{color:var(--muted)}
.ac-err{color:var(--err)}
.ac-ok-text{color:var(--ok)}
.ac-grow{flex:1}
.ac-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ac-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ac-eyebrow{font:600 11px/1.3 var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin:0 0 6px}
.ac-display{font-size:26px;font-weight:700;letter-spacing:-.02em;line-height:1.15}
.ac-empty{padding:14px 0}

/* header */
.ac-bar{display:flex;align-items:center;gap:14px;padding:14px 22px;border-bottom:1px solid var(--line);
  background:linear-gradient(180deg,rgba(18,26,51,.95),rgba(12,18,38,.9));position:sticky;top:0;z-index:20;backdrop-filter:blur(6px)}
.ac-brand{display:flex;flex-direction:column}
.ac-title{font-size:18px;font-weight:750;letter-spacing:-.01em}
.ac-tagline{font:500 11px/1.2 var(--mono);color:var(--muted);letter-spacing:.08em;text-transform:uppercase}
.ac-conn{display:flex;align-items:center;gap:8px;padding:5px 12px;border:1px solid var(--line);border-radius:999px;background:var(--sunk);font-size:13px}
.ac-dot{width:9px;height:9px;border-radius:50%;background:var(--muted)}
.ac-conn-open .ac-dot,.ac-conn-demo .ac-dot{background:var(--ok);box-shadow:0 0 0 0 rgba(95,211,154,.6);animation:ac-ping 2.4s infinite}
.ac-conn-connecting .ac-dot{background:var(--warn)}
.ac-conn-closed .ac-dot{background:var(--err)}

/* tabs */
.ac-tabs{display:flex;gap:4px;padding:10px 22px 0;border-bottom:1px solid var(--line);overflow-x:auto}
.ac-tab{display:inline-flex;align-items:center;gap:7px;background:transparent;color:var(--muted);border:0;border-bottom:2px solid transparent;
  padding:9px 14px 11px;font:500 14px var(--sans);cursor:pointer;white-space:nowrap;border-radius:8px 8px 0 0}
.ac-tab:hover{color:var(--fg);background:rgba(255,255,255,.03)}
.ac-tab[aria-selected=true]{color:var(--fg);border-bottom-color:var(--cyan);background:linear-gradient(180deg,transparent,var(--cyan-soft))}

/* layout */
.ac-grid{display:grid;grid-template-columns:minmax(240px,290px) minmax(0,1fr) minmax(280px,360px);gap:18px;padding:18px 22px 40px;align-items:start}
.ac-grid-2{grid-template-columns:minmax(0,1fr) 400px}
.ac-grid-diff{grid-template-columns:minmax(240px,320px) minmax(0,1fr)}
.ac-grid-map{grid-template-columns:minmax(0,1fr) minmax(260px,340px)}
@media (max-width:1100px){.ac-grid,.ac-grid-2,.ac-grid-diff,.ac-grid-map{grid-template-columns:1fr}}
.ac-col{display:flex;flex-direction:column;gap:18px;min-width:0}
.ac-col-side{position:sticky;top:84px}
@media (max-width:1100px){.ac-col-side{position:static}}
.ac-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}

/* panels */
.ac-panel{background:linear-gradient(180deg,var(--panel2),var(--panel));border:1px solid var(--line);border-radius:var(--r);padding:16px 18px;box-shadow:var(--shadow);min-width:0}
.ac-panel h2{font:650 12px/1.3 var(--mono);text-transform:uppercase;letter-spacing:.12em;color:var(--muted);display:flex;align-items:center;gap:8px}
.ac-panel-head{margin-bottom:12px}
.ac-panel h2.ac-display,.ac-settings h2.ac-display{font:700 26px/1.15 var(--sans);text-transform:none;letter-spacing:-.02em;color:var(--fg)}
.ac-panel-head h2{flex:1}
.ac-pill{font:600 11px/1 var(--mono);padding:4px 8px;border-radius:999px;background:var(--sunk);border:1px solid var(--line);color:var(--muted)}
.ac-pill-on{color:#0a0f1f;background:var(--ok);border-color:var(--ok)}
.ac-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.ac-item{padding:9px 10px;border-radius:10px;border:1px solid transparent;background:rgba(255,255,255,.015)}
.ac-item[role=option]{cursor:pointer;transition:background .15s,border-color .15s}
.ac-item[role=option]:hover{background:rgba(111,211,255,.06)}
.ac-sel{border-color:rgba(111,211,255,.55)!important;background:var(--cyan-soft)!important}
.ac-badge{display:inline-flex;align-items:center;gap:4px;font:600 11px/1 var(--mono);padding:4px 7px;border-radius:6px;border:1px solid var(--line2);color:var(--muted);white-space:nowrap}
.ac-badge.ac-st-ok{color:var(--ok);border-color:rgba(95,211,154,.5)}
.ac-badge.ac-st-error{color:var(--err);border-color:rgba(255,139,126,.5)}
.ac-badge.ac-st-blocked,.ac-badge.ac-st-running{color:var(--amber);border-color:rgba(245,184,74,.5)}
.ac-badge.ac-live{color:var(--ok);border-color:rgba(95,211,154,.5)}
.ac-tag{font:500 11.5px/1 var(--mono);padding:4px 7px;border-radius:6px;background:var(--sunk);color:var(--fg);border:1px solid var(--line)}
.ac-chip{--c:var(--muted);display:inline-flex;align-items:center;gap:6px;font:600 12px/1 var(--sans);padding:5px 9px;border-radius:999px;color:var(--c);
  background:color-mix(in srgb,var(--c) 14%,transparent);border:1px solid color-mix(in srgb,var(--c) 45%,transparent)}
.ac-target{color:#cdb8ff;word-break:break-all}

/* buttons and inputs */
.ac-btn{display:inline-flex;align-items:center;gap:7px;background:var(--panel2);color:var(--fg);border:1px solid var(--line2);border-radius:10px;
  padding:8px 14px;font:550 13.5px var(--sans);cursor:pointer;transition:transform .12s,background .15s,border-color .15s}
.ac-btn:hover:not(:disabled){background:#1f2b52;border-color:#4a5f9c}
.ac-btn:active:not(:disabled){transform:translateY(1px)}
.ac-btn:disabled{opacity:.45;cursor:not-allowed}
.ac-btn-small{padding:4px 9px;font-size:12.5px;border-radius:8px}
.ac-btn-block{width:100%;justify-content:center;margin-bottom:10px}
.ac-btn-primary{background:#1d5c87;border-color:#3a8bc0;color:#fff}
.ac-btn-primary:hover:not(:disabled){background:#236ea1}
.ac-btn-danger{background:#8e2a24;border-color:#d4554b;color:#fff}
.ac-allow{background:#1d7a4b;border-color:#36b073;color:#fff}
.ac-allow:hover:not(:disabled){background:#22905a}
.ac-deny{background:#8e2a24;border-color:#d4554b;color:#fff}
.ac-deny:hover:not(:disabled){background:#a3332c}
.ac-iconbtn{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:8px;border:1px solid var(--line);background:var(--sunk);color:var(--muted);cursor:pointer}
.ac-iconbtn:hover{color:var(--fg);border-color:var(--line2)}
.ac-linkbtn{background:none;border:0;color:var(--fg);font:inherit;cursor:pointer;text-align:left;padding:2px 0}
.ac-linkbtn:hover:not(:disabled) strong{text-decoration:underline}
.ac-rot{transform:rotate(90deg)}
.ac-root kbd{font:600 11px var(--mono);padding:1px 5px;border-radius:4px;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.25)}
.ac-root :focus-visible{outline:2px solid var(--cyan);outline-offset:2px;border-radius:6px}
.ac-root select,.ac-input{background:var(--sunk);color:var(--fg);border:1px solid var(--line2);border-radius:9px;padding:7px 10px;font:inherit}
.ac-input{width:100%}
.ac-input-sm{width:84px;padding:4px 8px}
.ac-seg{display:inline-flex;padding:3px;border-radius:12px;background:var(--sunk);border:1px solid var(--line)}
.ac-seg-btn{display:inline-flex;align-items:center;gap:6px;background:transparent;border:0;color:var(--muted);padding:6px 12px;border-radius:9px;font:600 13px var(--sans);cursor:pointer}
.ac-seg-btn[aria-checked=true]{background:var(--panel2);color:var(--fg);box-shadow:0 0 0 1px var(--line2),0 4px 10px -4px rgba(0,0,0,.6)}
.ac-seg-lg .ac-seg-btn{padding:8px 16px;font-size:14px}
.ac-seg-lg .ac-seg-btn[aria-checked=true]{color:var(--cyan)}

/* sessions and agents */
.ac-following{display:flex;align-items:center;gap:6px;color:var(--ok);font-size:13px;margin-bottom:10px}
.ac-session{display:flex;align-items:center;gap:10px}
.ac-session-body{display:flex;flex-direction:column;flex:1;min-width:0}
.ac-session-body strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ac-tool-dot{display:grid;place-items:center;width:30px;height:30px;border-radius:9px;background:var(--sunk);border:1px solid var(--line);color:var(--amber)}
.ac-live-dot{width:8px;height:8px;border-radius:50%;background:var(--ok);animation:ac-ping 2.4s infinite}
.ac-agent{padding:0;--c:var(--muted)}
.ac-agent-btn{display:flex;align-items:center;gap:10px;width:100%;background:none;border:0;color:inherit;font:inherit;text-align:left;padding:8px 10px;cursor:pointer;border-radius:10px}
.ac-agent-btn:hover{background:rgba(255,255,255,.03)}
.ac-agent-body{display:flex;flex-direction:column;min-width:0}
.ac-agent-doing{font-size:12.5px;color:var(--c);overflow:hidden;text-overflow:ellipsis}
.ac-agent-waiting{border-color:rgba(245,184,74,.6)}
.ac-agent-blocked{border-color:rgba(255,139,126,.6)}
.ac-avatar{flex:none;overflow:visible}

/* avatar motion */
.ac-av-working .ac-av-body{animation:ac-bob 1.1s ease-in-out infinite}
.ac-av-waiting .ac-av-ring{animation:ac-pulse 1.4s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
.ac-av-blocked .ac-av-ring{opacity:.9}
.ac-av-idle .ac-av-eyes{animation:ac-blink 5s infinite;transform-box:fill-box;transform-origin:center}

/* focus hero */
.ac-hero{--c:var(--cyan);position:relative;overflow:hidden}
.ac-hero::before{content:"";position:absolute;inset:-40% -10% auto auto;width:360px;height:360px;border-radius:50%;
  background:radial-gradient(circle,color-mix(in srgb,var(--c) 22%,transparent),transparent 65%);pointer-events:none}
.ac-hero-stage{display:flex;gap:22px;align-items:center;position:relative}
.ac-hero-avatar{display:grid;place-items:center;width:140px;height:150px;border-radius:20px;background:radial-gradient(circle at 50% 80%,#1d2a55,#0d1429 70%);
  border:1px solid var(--line2);flex:none}
.ac-hero-busy{box-shadow:0 0 0 1px color-mix(in srgb,var(--c) 60%,transparent),0 0 40px -8px color-mix(in srgb,var(--c) 60%,transparent)}
.ac-hero-body{display:flex;flex-direction:column;gap:8px;min-width:0}
.ac-hero-role{font:500 14px var(--mono);color:var(--muted);margin-left:8px;letter-spacing:0}
.ac-hero-doing{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:15px;word-break:break-all}
.ac-hero-stats{display:flex;gap:18px;list-style:none;margin:4px 0 0;padding:0;align-items:baseline}
.ac-hero-stats strong{font-size:20px}
.ac-crew{margin-top:16px;padding-top:14px;border-top:1px dashed var(--line)}
.ac-crew-list{display:flex;gap:10px;flex-wrap:wrap;list-style:none;margin:0;padding:0}
.ac-crew-btn{display:flex;align-items:center;gap:8px;padding:6px 12px 6px 6px;border-radius:12px;background:var(--sunk);border:1px solid var(--line);color:var(--fg);font:inherit;cursor:pointer}
.ac-crew-btn:hover{border-color:var(--line2)}
.ac-crew-btn span{display:flex;flex-direction:column;text-align:left}
@media (max-width:640px){.ac-hero-stage{flex-direction:column;align-items:flex-start}}

/* city overview */
.ac-ov-grid{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
.ac-ov-card{display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:12px;background:var(--sunk);border:1px solid var(--line)}
.ac-ov-wait{border-color:rgba(245,184,74,.7);box-shadow:0 0 0 3px var(--amber-soft)}
.ac-ov-agents{display:flex;gap:10px;flex-wrap:wrap;list-style:none;margin:0;padding:0}
.ac-ov-agents li{display:flex;flex-direction:column;align-items:center;gap:2px}
.ac-ov-card .ac-svg{color:var(--amber)}

/* intent map */
.ac-tree,.ac-tree ul{list-style:none;margin:0;padding-left:18px;position:relative}
.ac-tree{padding-left:0}
.ac-tree ul::before{content:"";position:absolute;left:6px;top:0;bottom:10px;border-left:1px dashed var(--line2)}
.ac-plan{padding:3px 0}
.ac-plan-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 8px;border-radius:9px}
.ac-plan-row:hover{background:rgba(255,255,255,.025)}
.ac-plan-dot{width:10px;height:10px;border-radius:50%;border:2px solid var(--muted);flex:none}
.ac-plan-label{flex:1;min-width:120px}
.ac-plan-active>.ac-plan-row{background:var(--cyan-soft)}
.ac-plan-active>.ac-plan-row .ac-plan-dot{border-color:var(--cyan);background:var(--cyan);animation:ac-ping 2s infinite}
.ac-plan-active>.ac-plan-row .ac-plan-label{color:var(--cyan);font-weight:650}
.ac-plan-done>.ac-plan-row .ac-plan-dot{border-color:var(--ok);background:var(--ok)}
.ac-plan-done>.ac-plan-row .ac-plan-label{color:var(--muted);text-decoration:line-through;text-decoration-color:rgba(163,174,203,.5)}
.ac-plan-pruned>.ac-plan-row .ac-plan-label{color:#8791ad;text-decoration:line-through}
.ac-plan-pruned>.ac-plan-row .ac-plan-dot{border-style:dashed}
.ac-plan-failed>.ac-plan-row .ac-plan-label{color:var(--err)}
.ac-plan-failed>.ac-plan-row .ac-plan-dot{border-color:var(--err)}
.ac-conf{display:inline-flex;align-items:center;gap:6px}
.ac-conf meter{width:64px;height:7px}
.ac-conf-low{color:var(--amber)}

/* approval gate */
.ac-gate{border:1.5px solid var(--amber);background:linear-gradient(180deg,#2a2412,#171a2c 70%);
  box-shadow:0 0 0 4px var(--amber-soft),0 18px 40px -16px rgba(245,184,74,.45);animation:ac-glow 2.2s ease-in-out infinite}
.ac-gate h2{color:var(--amber);margin-bottom:12px}
.ac-gate-eyebrow{display:flex;align-items:center;gap:6px;font:700 12px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:#ffd27a;margin-bottom:8px}
.ac-gate-target{display:block;padding:8px 10px;border-radius:8px;background:rgba(0,0,0,.35);border:1px solid rgba(245,184,74,.35);color:#ffe2a8}
.ac-gate-actions{margin:14px 0 8px}
.ac-gate-actions .ac-btn{padding:10px 18px;font-size:14.5px}
.ac-gate-idle p{display:flex;align-items:center;gap:6px}
.ac-dl{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin:0}
.ac-dl dt{color:var(--muted);font-size:13px}
.ac-dl dd{margin:0;word-break:break-word}

/* replay */
.ac-range-wrap{position:relative;padding-bottom:10px}
.ac-range-wrap input[type=range]{width:100%;accent-color:var(--cyan)}
.ac-ticks{position:absolute;left:8px;right:8px;bottom:0;height:8px;pointer-events:none}
.ac-tick{position:absolute;width:3px;height:8px;margin-left:-1px;border-radius:2px;background:var(--amber)}
.ac-cp-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.ac-cp{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:10px;background:var(--sunk);border:1px solid var(--line)}

/* narrative timeline */
.ac-filters{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.ac-filters label{display:flex;flex-direction:column;gap:4px;font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.ac-filters select{font:13px var(--sans);text-transform:none;letter-spacing:0}
.ac-turns{list-style:none;margin:0;padding:0 4px 0 0;display:flex;flex-direction:column;gap:14px;max-height:62vh;overflow:auto}
.ac-turn{position:relative;padding-left:16px}
.ac-turn::before{content:"";position:absolute;left:14px;top:34px;bottom:4px;border-left:2px solid var(--line)}
.ac-turn.ac-st-error::before{border-color:rgba(255,139,126,.4)}
.ac-turn-head{display:flex;align-items:center;gap:10px;margin:0 0 8px -16px}
.ac-turn-title{font-weight:650}
.ac-entries{list-style:none;margin:0;padding:0 0 0 22px;display:flex;flex-direction:column;gap:8px}
.ac-entry{--c:var(--muted);position:relative;padding:10px 12px;border-radius:12px;background:var(--sunk);border:1px solid var(--line);
  border-left:3px solid var(--c);animation:ac-in .35s ease-out both}
.ac-entry::before{content:"";position:absolute;left:-24px;top:18px;width:9px;height:9px;border-radius:50%;background:var(--c);box-shadow:0 0 0 3px var(--panel)}
.ac-entry.ac-st-error{border-color:rgba(255,139,126,.45);border-left-color:var(--err)}
.ac-entry.ac-st-blocked{border-color:rgba(245,184,74,.45);border-left-color:var(--amber)}
.ac-entry.ac-st-running{box-shadow:0 0 0 1px color-mix(in srgb,var(--c) 40%,transparent)}
.ac-entry-main{display:flex;align-items:center;gap:10px}
.ac-entry-icon{display:grid;place-items:center;width:30px;height:30px;border-radius:9px;flex:none;color:var(--c);background:color-mix(in srgb,var(--c) 14%,transparent)}
.ac-entry-text{flex:1;min-width:0;line-height:1.4}
.ac-entry-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.ac-entry-summary{margin:6px 0 0 40px;color:var(--muted);font-size:13px}
.ac-tech{margin:10px 0 0 40px;padding:10px 12px;border-radius:10px;background:rgba(0,0,0,.25);border:1px dashed var(--line2);font-size:12.5px}
.ac-cp-marker{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:-2px 0 8px;padding:0 0 8px;border-bottom:1px dashed rgba(245,184,74,.45);color:var(--amber)}
.ac-cp-marker .ac-eyebrow{margin:0;color:var(--amber)}

/* 2D map */
.ac-map-frame{border-radius:12px;overflow:hidden;border:1px solid var(--line);background:#0d1428}
.ac-map-svg{display:block;width:100%;height:auto}
.ac-map-label{font:600 15px var(--mono);fill:#a3aecb;letter-spacing:.08em;text-transform:uppercase}
.ac-map-station{font:700 14px var(--sans);fill:#e8ecf8}
.ac-map-count{font:800 14px var(--sans);fill:#0a0f1f}
.ac-map-name{font:700 13px var(--sans);fill:#e8ecf8}
.ac-map-name-bg{fill:#0a0f1f;opacity:.82;stroke:#33467a}
.ac-map-sub{font:500 11px var(--mono);fill:#a3aecb}
.ac-bubble-text{font:600 13px var(--mono);fill:#0f1730}
.ac-map-agent{transition:transform .9s cubic-bezier(.4,.1,.2,1);cursor:pointer;outline:none}
.ac-map-agent:focus-visible .ac-map-name-bg,.ac-map-focus .ac-map-name-bg{stroke:#6fd3ff;stroke-width:2.5}
.ac-bubble{animation:ac-pop .3s ease-out both}
.ac-radar path{animation:ac-spin 4s linear infinite;transform-box:fill-box;transform-origin:0 100%}
.ac-beacon{animation:ac-blinkfill 1s steps(2) infinite}
.ac-station-busy rect:first-child{filter:drop-shadow(0 0 10px rgba(255,255,255,.08))}
.ac-legend{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;font-size:13px}
.ac-legend li{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ac-map h3.ac-eyebrow{margin-top:14px}
.ac-map-compact .ac-legend,.ac-map-compact h3{display:none}

/* diff observatory */
.ac-file-path{display:block;word-break:break-all;color:var(--fg);margin-bottom:4px}
.ac-add-text{color:var(--ok)}
.ac-del-text{color:var(--err)}
.ac-diff-file{margin-bottom:10px}
.ac-diff{font:12.5px/1.55 var(--mono);border:1px solid var(--line);border-radius:10px;overflow:auto;max-height:68vh;background:#0b1124}
.ac-dl-row{display:grid;grid-template-columns:42px 42px 1fr;min-width:max-content}
.ac-ln{color:#7d88a8;text-align:right;padding:0 8px;user-select:none;border-right:1px solid var(--line)}
.ac-diff-code{white-space:pre;padding:0 12px}
.ac-sign{display:inline-block;width:14px;color:var(--muted)}
.ac-op-add{background:rgba(95,211,154,.12)}
.ac-op-add .ac-sign{color:var(--ok)}
.ac-op-del{background:rgba(255,139,126,.12)}
.ac-op-del .ac-sign{color:var(--err)}
.ac-op-none{background:repeating-linear-gradient(135deg,transparent 0 6px,rgba(255,255,255,.025) 6px 12px)}
.ac-diff-gap{padding:4px 12px;color:var(--muted);background:var(--panel2);border-block:1px dashed var(--line);font-size:11.5px}
.ac-split-row{display:grid;grid-template-columns:1fr 1fr;min-width:0}
.ac-split-head{position:sticky;top:0;background:var(--panel2);font:600 11px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.ac-split-head span{padding:6px 12px}
.ac-split-cell{display:grid;grid-template-columns:42px 1fr;overflow:hidden}
.ac-split-cell+.ac-split-cell{border-left:1px solid var(--line)}
.ac-split-cell .ac-diff-code{overflow:hidden;text-overflow:ellipsis}

/* callouts, dialogs */
.ac-callout{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:12px;border:1px solid var(--line2);background:var(--sunk);margin:8px 0}
.ac-callout-info{border-color:rgba(111,211,255,.35);background:rgba(111,211,255,.06)}
.ac-callout-info>.ac-svg{color:var(--cyan)}
.ac-callout-warn{border-color:rgba(245,184,74,.55);background:var(--amber-soft);color:#ffe2a8}
div.ac-callout[data-testid=diff-skipped]{flex-direction:row;align-items:center}
.ac-overlay{position:fixed;inset:0;background:rgba(4,7,16,.72);display:grid;place-items:center;z-index:50;padding:20px;animation:ac-fade .2s ease-out}
.ac-dialog{width:min(560px,100%);max-height:90vh;overflow:auto;background:linear-gradient(180deg,#1a2548,#121a33);border:1px solid var(--line2);border-radius:18px;
  padding:22px;box-shadow:0 30px 80px -20px rgba(0,0,0,.9);display:flex;flex-direction:column;gap:12px;animation:ac-pop .25s ease-out}
.ac-dialog-title{display:flex;align-items:center;gap:10px;font-size:19px;font-weight:700}
.ac-dialog-actions{justify-content:flex-end;margin-top:4px}
.ac-filelist{margin:0;padding:10px 14px 10px 30px;border-radius:10px;background:rgba(0,0,0,.25);border:1px solid var(--line);max-height:200px;overflow:auto}
.ac-field{display:flex;flex-direction:column;gap:6px;color:var(--muted)}

/* settings */
.ac-settings{padding:22px;display:flex;flex-direction:column;gap:18px;max-width:1200px}
.ac-settings-intro{display:flex;flex-direction:column;gap:8px;max-width:760px}
.ac-settings-intro .ac-display{display:flex;align-items:center;gap:10px}
.ac-settings-intro p{color:var(--muted);font-size:15px}
.ac-int-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px}
.ac-int-on{border-color:rgba(95,211,154,.5)}
.ac-share{margin:12px 0;padding:10px 12px;border-radius:10px;background:var(--sunk);border:1px solid var(--line)}

/* memory, cards, forms */
.ac-form{display:flex;flex-direction:column;gap:10px}
.ac-form label{display:flex;flex-direction:column;gap:5px;color:var(--muted)}
.ac-form label.ac-check,.ac-check{flex-direction:row;align-items:center;gap:8px;color:var(--fg);display:flex}
.ac-why{margin:0;padding-left:18px;color:var(--amber);font-size:13px}
.ac-help{font-size:12px;margin:4px 0}
.ac-lesson{border-color:var(--line);margin-bottom:8px;background:var(--sunk);padding:14px}
.ac-quote{color:#cdb8ff;font-style:italic}
.ac-lesson-text{margin:0 0 8px;font-weight:650;font-size:15px}
.ac-lesson code,.ac-pre{font-family:var(--mono);font-size:12px;color:#a5d6ff}
.ac-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:0}
.ac-stat{background:var(--sunk);border:1px solid var(--line);border-radius:12px;padding:12px}
.ac-stat dt{color:var(--muted);font-size:12px}
.ac-stat dd{margin:0;font-size:28px;font-weight:750;letter-spacing:-.02em}
.ac-pre{white-space:pre-wrap;word-break:break-word;background:var(--sunk);border:1px solid var(--line);border-radius:10px;padding:10px;max-height:260px;overflow:auto}
.ac-card details{margin-top:10px}
.ac-card .ac-dl{margin-bottom:12px}
.ac-replay .ac-row{margin-bottom:8px}

@keyframes ac-ping{0%{box-shadow:0 0 0 0 rgba(95,211,154,.55)}70%{box-shadow:0 0 0 7px rgba(95,211,154,0)}100%{box-shadow:0 0 0 0 rgba(95,211,154,0)}}
@keyframes ac-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-2.5px)}}
@keyframes ac-pulse{0%,100%{opacity:.35;transform:scale(.94)}50%{opacity:1;transform:scale(1.04)}}
@keyframes ac-blink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.1)}}
@keyframes ac-glow{0%,100%{box-shadow:0 0 0 4px rgba(245,184,74,.12),0 18px 40px -16px rgba(245,184,74,.35)}50%{box-shadow:0 0 0 7px rgba(245,184,74,.2),0 18px 40px -12px rgba(245,184,74,.55)}}
@keyframes ac-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes ac-pop{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:none}}
@keyframes ac-fade{from{opacity:0}to{opacity:1}}
@keyframes ac-spin{to{transform:rotate(360deg)}}
@keyframes ac-blinkfill{50%{opacity:.45}}
@media (prefers-reduced-motion:reduce){
  .ac-root *,.ac-root *::before,.ac-root *::after{animation:none!important;transition:none!important}
}
`;
