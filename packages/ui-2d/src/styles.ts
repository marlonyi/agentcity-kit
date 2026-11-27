/** Dark "control room" theme. Colors chosen for WCAG AA contrast on #0d1117. */
export const controlRoomCss = `
.ac-root{--bg:#0d1117;--panel:#161b22;--line:#30363d;--fg:#e6edf3;--muted:#9da7b3;--ok:#3fb950;--err:#ff7b72;--warn:#e3b341;--accent:#58a6ff;
  background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;min-height:100vh;}
.ac-root *{box-sizing:border-box}
.ac-bar{display:flex;align-items:center;gap:16px;padding:10px 16px;border-bottom:1px solid var(--line);background:var(--panel)}
.ac-title{font-size:16px;margin:0;flex:1}
.ac-conn{display:flex;align-items:center;gap:6px}
.ac-dot{width:10px;height:10px;border-radius:50%;background:var(--muted)}
.ac-conn-open .ac-dot,.ac-conn-demo .ac-dot{background:var(--ok)}
.ac-conn-connecting .ac-dot{background:var(--warn)}
.ac-conn-closed .ac-dot{background:var(--err)}
.ac-grid{display:grid;grid-template-columns:260px 1fr 340px;gap:12px;padding:12px}
@media (max-width:1000px){.ac-grid{grid-template-columns:1fr}}
.ac-col{display:flex;flex-direction:column;gap:12px;min-width:0}
.ac-panel{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 12px}
.ac-panel h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:0 0 8px}
.ac-list{list-style:none;margin:0;padding:0}
.ac-item{padding:6px 8px;border-radius:6px;border:1px solid transparent}
.ac-item[role=option]{cursor:pointer}
.ac-item[role=option]:hover{background:#1f2630}
.ac-sel{border-color:var(--accent);background:#1a2332}
.ac-sub{font-size:12px;color:var(--muted);margin-left:22px}
.ac-muted{color:var(--muted)}
.ac-icon{display:inline-block;width:18px;text-align:center;margin-right:4px}
.ac-badge{font-size:11px;padding:0 6px;border-radius:10px;border:1px solid var(--line);margin-left:6px;color:var(--muted)}
.ac-badge.ac-st-ok{color:var(--ok);border-color:var(--ok)}
.ac-badge.ac-st-error{color:var(--err);border-color:var(--err)}
.ac-badge.ac-st-blocked,.ac-warn{color:var(--warn);border-color:var(--warn)}
.ac-live{color:var(--ok);border-color:var(--ok)}
.ac-agent-waiting{border-color:var(--warn)}
.ac-agent-blocked{border-color:var(--err)}
.ac-tl{max-height:55vh;overflow:auto}
.ac-target{color:#d2a8ff;word-break:break-all}
.ac-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ac-row h2{flex:1;margin:0}
.ac-timeline .ac-row{margin-bottom:8px}
.ac-tree,.ac-tree ul{list-style:none;margin:0;padding-left:14px;border-left:1px dashed var(--line)}
.ac-tree{padding-left:0;border:0}
.ac-plan{padding:3px 0}
.ac-plan-done>.ac-row>span:first-child{text-decoration:line-through;color:var(--muted)}
.ac-plan-pruned>.ac-row>span:first-child{text-decoration:line-through;color:#6e7681}
.ac-plan-active>.ac-row>span:first-child{color:var(--accent);font-weight:600}
.ac-plan-failed>.ac-row>span:first-child{color:var(--err)}
.ac-conf meter{width:60px;height:8px}
.ac-gate{border:2px solid var(--warn);box-shadow:0 0 0 3px rgba(227,179,65,.15)}
.ac-dl{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;margin:0 0 10px}
.ac-dl dt{color:var(--muted)}
.ac-dl dd{margin:0;word-break:break-all}
.ac-btn{background:#21262d;color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:6px 14px;font:inherit;cursor:pointer}
.ac-btn:hover{background:#30363d}
.ac-btn:disabled{opacity:.5;cursor:not-allowed}
.ac-btn-small{padding:1px 8px;font-size:12px}
.ac-allow{background:#238636;border-color:#2ea043;color:#fff}
.ac-deny{background:#8e1519;border-color:#da3633;color:#fff}
.ac-root :focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.ac-root select{background:#0d1117;color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:3px 6px}
.ac-replay input[type=range]{width:100%}
.ac-tabs{display:flex;gap:4px;padding:8px 12px 0}
.ac-tab{background:transparent;color:var(--muted);border:1px solid var(--line);border-bottom:0;border-radius:6px 6px 0 0;padding:6px 14px;font:inherit;cursor:pointer}
.ac-tab[aria-selected=true]{background:var(--panel);color:var(--fg)}
.ac-grid-2{grid-template-columns:1fr 380px}
@media (max-width:1000px){.ac-grid-2{grid-template-columns:1fr}}
.ac-grow{flex:1}
.ac-input{width:100%;background:#0d1117;color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:6px 8px;font:inherit}
.ac-form{display:flex;flex-direction:column;gap:8px}
.ac-form label{display:flex;flex-direction:column;gap:4px;color:var(--muted)}
.ac-form label.ac-check{flex-direction:row;align-items:center;gap:8px;color:var(--fg)}
.ac-why{margin:0;padding-left:18px;color:var(--warn);font-size:13px}
.ac-err{color:var(--err)}
.ac-help{font-size:12px;margin:4px 0}
.ac-lesson{border-color:var(--line);margin-bottom:8px}
.ac-lesson-text{margin:0 0 6px;font-weight:600}
.ac-lesson code,.ac-pre{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;color:#a5d6ff}
.ac-stats{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0}
.ac-stat{background:#0d1117;border:1px solid var(--line);border-radius:6px;padding:8px}
.ac-stat dt{color:var(--muted);font-size:12px}
.ac-stat dd{margin:0;font-size:24px;font-weight:700}
.ac-pre{white-space:pre-wrap;word-break:break-word;background:#0d1117;border:1px solid var(--line);border-radius:6px;padding:8px;max-height:260px;overflow:auto}
.ac-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
`;
