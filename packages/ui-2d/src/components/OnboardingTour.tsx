import { driver, type DriveStep } from 'driver.js';
import { toast } from 'sonner';
import type { Lang } from '@agent-city/ui-core';

export type TourId = 'menu' | 'control' | '3d' | 'diff' | 'memory' | 'replay' | 'settings';

const TOUR_PREFIX = 'agentcity.tour.v2.';

type TourStepDef = {
  element?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  titleEs: string;
  titleEn: string;
  descEs: string;
  descEn: string;
};

const TOURS: Record<TourId, TourStepDef[]> = {
  menu: [
    {
      titleEs: 'Bienvenido a AgentCity AC-01',
      titleEn: 'Welcome to AgentCity AC-01',
      descEs:
        'Esta guía rápida te muestra el Menú Principal. Además, cada vista tiene su propio tutorial detallado que explica cada botón y panel. Puedes repetirlo cuando quieras con el botón «Tutorial» o con ⌘K.',
      descEn:
        'This quick guide covers the Main Menu. Each view also has its own detailed tour explaining every control. Replay any tour anytime via the "Tutorial" button or ⌘K.',
    },
    {
      element: '.ac-rail-status',
      side: 'right',
      align: 'center',
      titleEs: 'Estado del motor local',
      titleEn: 'Local engine status',
      descEs:
        'Indica si la consola está conectada a tu motor local (127.0.0.1:4317). Todo corre 100 % en tu PC: tus archivos, diffs y memoria nunca salen sin tu permiso.',
      descEn:
        'Shows live connection to your local engine (127.0.0.1:4317). Everything runs 100% locally on your machine.',
    },
    {
      element: '#tab-control',
      side: 'right',
      align: 'center',
      titleEs: 'Operación en vivo · Control',
      titleEn: 'Live Operations · Control',
      descEs:
        'Tu centro de mando principal: telemetría de tokens, ahorro real por proveedor, sesiones en vivo, línea de tiempo, aprobaciones y mapa de intención.',
      descEn:
        'Main command center: live token telemetry, provider savings, active sessions, timeline, approval gate, and intent map.',
    },
    {
      element: '#tab-3d',
      side: 'right',
      align: 'center',
      titleEs: 'Operación en vivo · Estudio 3D',
      titleEn: 'Live Operations · 3D Studio',
      descEs:
        'Maqueta arquitectónica 3D a pantalla completa para ver tus agentes moviéndose en tiempo real entre estaciones, delegando a subagentes y mostrando eficiencia.',
      descEn:
        'Full-bleed 3D architectural maquette showing agents gliding between stations, delegating to subagents, and reporting efficiency in real time.',
    },
    {
      element: '#tab-diff',
      side: 'right',
      align: 'center',
      titleEs: 'Observatorio · Diferencias',
      titleEn: 'Observatory · Diffs',
      descEs:
        'Revisa el antes y después de cada archivo modificado por tus agentes (con secretos protegidos) y rebobina cambios malos con 1 clic.',
      descEn:
        'Inspect before/after diffs of every edited file (with secrets redacted) and rewind unwanted changes in 1 click.',
    },
    {
      element: '#tab-memory',
      side: 'right',
      align: 'center',
      titleEs: 'Observatorio · Memoria Autónoma',
      titleEn: 'Observatory · Autonomous Memory',
      descEs:
        'Base de conocimiento 100 % automática: aprende sola de errores verificados por tests/builds y los comparte entre Antigravity, Claude Code, Cursor, Codex y Gemini CLI.',
      descEn:
        '100% autonomous knowledge base: learns from verified test/build fixes and shares them across all your AI tools.',
    },
    {
      element: '#tab-replay',
      side: 'right',
      align: 'center',
      titleEs: 'Observatorio · Repetición',
      titleEn: 'Observatory · Replay',
      descEs:
        'Reproduce sesiones pasadas como un video (0.5x–8x), salta entre checkpoints y exporta tarjetas resumen en Markdown o PNG.',
      descEn:
        'Play back recorded sessions like a video (0.5x–8x), jump between checkpoints, and export Markdown/PNG summary cards.',
    },
    {
      element: '#tab-settings',
      side: 'right',
      align: 'center',
      titleEs: 'Sistema · Ajustes',
      titleEn: 'System · Settings',
      descEs:
        'Configura el tema (Claro/Oscuro), Presupuesto de tokens por sesión, Políticas de seguridad legibles, Ecosistema conectado e integraciones (GitHub, Slack, OTel).',
      descEn:
        'Configure Light/Dark theme, per-session Token Budget, human-readable Security Policies, Connected Ecosystem, and optional Integrations.',
    },
    {
      element: '.ac-rail-dock',
      side: 'right',
      align: 'end',
      titleEs: 'Tutorial, Comandos (⌘K), Tema e Idioma',
      titleEn: 'Tutorial, Command Deck (⌘K), Theme & Language',
      descEs:
        'Desde aquí abajo puedes relanzar el tutorial detallado de la vista actual, abrir ⌘K para saltar rápido a cualquier función, cambiar Claro/Oscuro o cambiar ES/EN.',
      descEn:
        'Replay the detailed tour of the current view, open ⌘K for instant navigation, toggle Light/Dark theme, or switch ES/EN.',
    },
  ],

  control: [
    {
      element: '.ac-deck',
      side: 'bottom',
      align: 'center',
      titleEs: 'Franja de Telemetría y Ahorro',
      titleEn: 'Live Telemetry & Savings Deck',
      descEs:
        'Muestra los tokens reales de la sesión, la barra de Presupuesto (verde <80 %, naranja 80 %, rojo 100 %), el porcentaje de ahorro frente al modelo Frontier de tu proveedor (Opus / Pro / Frontier), agentes activos y la gráfica por modelo.',
      descEn:
        'Live session tokens, Budget progress bar (green <80%, orange 80%, red 100%), savings vs your provider’s Frontier baseline, active agents, and per-model bar chart.',
    },
    {
      element: '.ac-pane-roster',
      side: 'right',
      align: 'start',
      titleEs: 'Sesiones y Agentes',
      titleEn: 'Sessions & Agents Roster',
      descEs:
        'Las sesiones activas (● verde) aparecen siempre arriba. Usa «En vivo / Todas» para filtrar, pulsa «Seguir la sesión activa» para no perder foco y haz clic en cualquier agente para inspeccionarlo.',
      descEn:
        'Live sessions (green ●) always stay on top. Use "Live / All" to filter, enable "Follow active session", and click any agent to inspect it.',
    },
    {
      element: '.ac-stage-bar',
      side: 'bottom',
      align: 'center',
      titleEs: 'Enfoque / Ciudad y Controles',
      titleEn: 'Focus / City & Agent Controls',
      descEs:
        '«Enfoque» muestra solo la sesión seleccionada; «Ciudad» muestra todas las sesiones juntas. A la derecha puedes Pausar o Reanudar un agente en vivo.',
      descEn:
        '"Focus" shows only the selected session; "City" displays all sessions together. On the right you can Pause or Resume a live agent.',
    },
    {
      element: '.ac-pane-stage',
      side: 'left',
      align: 'start',
      titleEs: 'Línea de Tiempo y Filtros',
      titleEn: 'Narrative Timeline & Filters',
      descEs:
        'Audita cada paso agrupado por turno: filtra por Categoría (Leer, Escribir, Ejecutar, Tests…), por Agente o por Estado (ok, error, bloqueado) y expande cualquier paso para ver su detalle técnico.',
      descEn:
        'Audit every step grouped by turn: filter by Category (Read, Write, Execute, Test…), Agent, or Status (ok, error, blocked) and expand any row for technical details.',
    },
    {
      element: '.ac-pane-inspector',
      side: 'left',
      align: 'start',
      titleEs: 'Puerta de Aprobación y Mapa de Intención',
      titleEn: 'Approval Gate & Intent Map',
      descEs:
        'Cuando una política frena un comando peligroso o archivo secreto, aparece aquí para aprobar [A] o denegar [D]. Debajo verás el árbol de plan del agente y podrás podar ramas innecesarias.',
      descEn:
        'When a security policy pauses a dangerous command or secret file, approve [A] or deny [D] here. Below, inspect the agent’s live plan tree and prune branches.',
    },
  ],

  '3d': [
    {
      element: '.ac-studio-canvas-wrap',
      side: 'top',
      align: 'center',
      titleEs: 'Maqueta Arquitectónica 3D en Vivo',
      titleEn: 'Live 3D Architectural Maquette',
      descEs:
        'Arrastra para rotar y usa la rueda para hacer zoom. La Torre Central cambia a verde cuando ahorras delegando; los bots 3D viajan a las 7 estaciones (Leer, Buscar, Planificar, Escribir, Ejecutar, Probar, Comunicar) y los arcos naranjas muestran subagentes delegados.',
      descEn:
        'Drag to orbit and scroll to zoom. The Central Tower turns emerald when delegating & saving; 3D bots glide to the 7 stations and orange arcs show live subagent delegation.',
    },
    {
      element: '.ac-studio-hud-top',
      side: 'bottom',
      align: 'center',
      titleEs: 'Controles de Cámara, Filtro y Pantalla Completa',
      titleEn: 'Camera Presets, Filter & Fullscreen',
      descEs:
        'Alterna «Enfoque / Ciudad», filtra «En vivo / Todas», cambia la cámara entre «Iso», «Cenital» y «Seguir» (sigue al bot seleccionado), abre el «Inspector» lateral o expande a «Pantalla completa».',
      descEn:
        'Toggle "Focus / City", filter "Live / All", switch camera between "Iso", "Top", and "Follow", open the right "Inspector" drawer, or enter "Fullscreen".',
    },
    {
      element: '.ac-studio-hud-bottom',
      side: 'top',
      align: 'start',
      titleEs: 'Flujo en Tiempo Real (Ticker)',
      titleEn: 'Live Activity Ticker',
      descEs:
        'Muestra las últimas acciones reales ejecutadas en la sesión sin tapar la maqueta 3D. Si un agente necesita aprobación, aparecerán botones OK / Deny directamente sobre el bot 3D.',
      descEn:
        'Shows the latest real tool actions without blocking the 3D scene. If an agent needs approval, inline OK / Deny buttons appear directly above the 3D bot.',
    },
  ],

  diff: [
    {
      element: '.ac-grid-diff > section:first-child',
      side: 'right',
      align: 'start',
      titleEs: 'Selector de Sesión y Archivos Modificados',
      titleEn: 'Session Picker & Modified Files',
      descEs:
        'Cambia de sesión sin salir de Diferencias, filtra por nombre de archivo o agente y revisa cuántas líneas se agregaron (+N) o eliminaron (−N) en cada cambio.',
      descEn:
        'Switch sessions without leaving Diffs, filter by filename or agent, and inspect added (+N) / removed (−N) line stats per file.',
    },
    {
      element: '.ac-diff-panel',
      side: 'left',
      align: 'start',
      titleEs: 'Comparador Antes/Después y Rebobinar',
      titleEn: 'Before/After Diff Viewer & Instant Rewind',
      descEs:
        'Alterna entre vista «Dividido» (lado a lado) y «Unificado». Los archivos secretos (.env, claves) se ocultan automáticamente. Si el cambio tiene checkpoint, usa «Rebobinar» o «Bifurcar» arriba para revertirlo.',
      descEn:
        'Switch between "Split" and "Unified" views. Secret files (.env, keys) are automatically redacted. When a checkpoint exists, use "Rewind" or "Fork" at the top to undo it.',
    },
  ],

  memory: [
    {
      element: '.ac-mem-kpi-strip',
      side: 'bottom',
      align: 'center',
      titleEs: 'Estado de Memoria 100 % Autónoma',
      titleEn: '100% Autonomous Memory Status',
      descEs:
        'Siempre en modo «● Activo · Autónomo»: cuando un test, tsc, build o lint falla y luego pasa tras editar código, AgentCity guarda la lección verificada sola, la puntúa (+1/-1) y archiva duplicados automáticamente.',
      descEn:
        'Always-on "● Active · Autonomous": when a test, tsc, build, or lint fails and passes after edits, AgentCity saves the verified lesson, auto-scores (+1/-1), and cleans duplicates automatically.',
    },
    {
      element: '.ac-mem-layout .ac-grid > .ac-col:first-child',
      side: 'right',
      align: 'start',
      titleEs: 'Base de Lecciones Verificadas',
      titleEn: 'Verified Lessons Library',
      descEs:
        'Busca por texto o filtra por Proyecto, #Etiqueta o Archivadas. Cada tarjeta muestra el puntaje automático (+score · usos), el agente que la descubrió y la evidencia real del test que la validó.',
      descEn:
        'Search or filter by Project, #Tag, or Archived. Each card shows its auto-score (+score · uses), source agent, and the real test evidence that verified it.',
    },
    {
      element: '.ac-mem-layout .ac-grid > .ac-col:last-child',
      side: 'left',
      align: 'start',
      titleEs: 'Brief Inyectado al Agente e Impacto',
      titleEn: 'Agent Startup Brief & Impact',
      descEs:
        'Muestra el Top-5 verificado que AgentCity sincroniza e inyecta automáticamente al iniciar sesión en Antigravity, Claude Code, Cursor y Codex, más el botón «Copiar brief» y las métricas de impacto.',
      descEn:
        'Shows the Top-5 verified rules automatically synced and injected at session start across Antigravity, Claude Code, Cursor, and Codex, plus "Copy brief" and impact metrics.',
    },
  ],

  replay: [
    {
      element: '.ac-replay',
      side: 'bottom',
      align: 'center',
      titleEs: 'Reproductor Tipo Video y Atajos',
      titleEn: 'Video-Style Player & Shortcuts',
      descEs:
        'Reproduce la sesión a 0.5x–8x, arrastra el fader a cualquier punto o usa los atajos de teclado: «Espacio» para Play/Pause y «← / →» para avanzar evento por evento.',
      descEn:
        'Play back the session at 0.5x–8x, scrub the timeline slider, or use keyboard shortcuts: "Space" for Play/Pause and "← / →" to step event by event.',
    },
    {
      element: '.ac-grid > .ac-col:first-child',
      side: 'right',
      align: 'start',
      titleEs: 'Estudio 3D y Línea de Tiempo Sincronizados',
      titleEn: 'Synced 3D Studio & Timeline',
      descEs:
        'Mientras reproduces o mueves el cursor, el escenario 3D y la línea de tiempo reconstruyen exactamente qué agente estaba activo en cada instante.',
      descEn:
        'As you play or scrub, both the 3D scene and timeline reconstruct the exact agent state at every moment.',
    },
    {
      element: '.ac-grid > .ac-col:last-child',
      side: 'left',
      align: 'start',
      titleEs: 'Sesiones, Checkpoints y Tarjeta Compartible',
      titleEn: 'Sessions, Checkpoints & Shareable Card',
      descEs:
        'Elige cualquier sesión grabada, salta a sus checkpoints (con opción de Rebobinar o Bifurcar) y exporta una tarjeta resumen en Markdown o imagen PNG.',
      descEn:
        'Pick any recorded session, jump to checkpoints (with Rewind or Fork), and export a summary card as Markdown or PNG.',
    },
  ],

  settings: [
    {
      element: '[data-testid="appearance"]',
      side: 'bottom',
      align: 'center',
      titleEs: 'Tema del Chasis y Estudio 3D',
      titleEn: 'Console Chassis & 3D Studio Theme',
      descEs:
        'Cambia en vivo entre «Claro Cerámico» y «Oscuro Grafito». El cambio se sincroniza inmediatamente con la iluminación y materiales del Estudio 3D.',
      descEn:
        'Switch live between "Daylight Ceramic" and "Nocturnal Graphite". Instantly syncs with 3D Studio lighting and materials.',
    },
    {
      element: '[aria-labelledby="ac-budget-h"]',
      side: 'bottom',
      align: 'center',
      titleEs: 'Presupuesto de Tokens por Sesión',
      titleEn: 'Per-Session Token Budget',
      descEs:
        'Fija un tope con 1 clic (500K, 1M, 2M, 5M o Sin límite). AgentCity avisa al 80 % y detiene llamadas al 100 % para evitar sorpresas en tu factura.',
      descEn:
        'Set a 1-click cap (500K, 1M, 2M, 5M, or Unlimited). AgentCity warns at 80% and stops tool calls at 100% to prevent runaway costs.',
    },
    {
      element: '[aria-labelledby="ac-pol-h"]',
      side: 'top',
      align: 'center',
      titleEs: 'Políticas de Seguridad (Pre-Tool)',
      titleEn: 'Security Policies (Pre-Tool)',
      descEs:
        'Reglas claras que se evalúan antes de cada comando o edición: pide permiso en archivos secretos (.env) o comandos destructivos (rm -rf, git push --force). Puedes pausar, borrar o añadir tus propias reglas.',
      descEn:
        'Human-readable rules evaluated before every command or edit: ask before touching secrets (.env) or destructive commands. Pause, delete, or add custom rules here.',
    },
    {
      element: '[aria-labelledby="ac-eco-h"]',
      side: 'top',
      align: 'center',
      titleEs: 'Ecosistema Conectado y Matriz 3-Tier',
      titleEn: 'Connected Ecosystem & 3-Tier Matrix',
      descEs:
        'Verifica qué agentes se han conectado a tu motor y la matriz óptima de 3 niveles (Arquitecto → Programador → Lector) para Anthropic, OpenAI y Google.',
      descEn:
        'See which AI tools have connected to your engine and the optimal 3-tier lineup (Architect → Builder → Reader) for Anthropic, OpenAI, and Google.',
    },
    {
      element: '.ac-int-grid',
      side: 'top',
      align: 'center',
      titleEs: 'Integraciones Opcionales (Opt-in)',
      titleEn: 'Optional Integrations (Opt-in)',
      descEs:
        'Todas empiezan apagadas por privacidad. Puedes activar comentarios en PRs de GitHub, alertas en Slack o exportación OpenTelemetry cuando lo necesites.',
      descEn:
        'All start off for privacy. Enable GitHub PR comments, Slack alerts, or OpenTelemetry export whenever you need them.',
    },
  ],
};

export function hasSeenTour(id: TourId): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(`${TOUR_PREFIX}${id}`) === '1';
  } catch {
    return true;
  }
}

export function markTourSeen(id: TourId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${TOUR_PREFIX}${id}`, '1');
  } catch {
    // ignore storage errors
  }
}

export const TOUR_LABELS: Record<TourId, { es: string; en: string }> = {
  menu: { es: 'Menú principal', en: 'Main menu' },
  control: { es: 'Control', en: 'Control' },
  '3d': { es: 'Estudio 3D', en: '3D Studio' },
  diff: { es: 'Diferencias', en: 'Diffs' },
  memory: { es: 'Memoria', en: 'Memory' },
  replay: { es: 'Repetición', en: 'Replay' },
  settings: { es: 'Ajustes', en: 'Settings' },
};

/** Launches the contextual interactive tour for either the main menu or a specific view. */
export function startOnboardingTour(id: TourId, lang: Lang): void {
  if (typeof window === 'undefined' || /jsdom/i.test(navigator.userAgent)) return;

  const rawSteps = TOURS[id] ?? TOURS.menu;
  // Filter to steps whose target element exists in the current DOM (or centered modal steps with no element)
  const validSteps = rawSteps.filter((s) => !s.element || document.querySelector(s.element));
  if (validSteps.length === 0) return;

  let finishedNormally = false;
  const es = lang === 'es';
  let drv: ReturnType<typeof driver> | null = null;

  const driveSteps: DriveStep[] = validSteps.map((s, idx) => ({
    ...(s.element ? { element: s.element } : {}),
    popover: {
      title: es ? s.titleEs : s.titleEn,
      description: es ? s.descEs : s.descEn,
      ...(s.side ? { side: s.side } : {}),
      ...(s.align ? { align: s.align } : {}),
      onNextClick: () => {
        if (idx >= validSteps.length - 1) {
          finishedNormally = true;
          markTourSeen(id);
          drv?.destroy();
          return;
        }
        drv?.moveNext();
      },
    },
  }));

  const moduleLabel = (es ? TOUR_LABELS[id].es : TOUR_LABELS[id].en).toUpperCase();

  drv = driver({
    showProgress: true,
    allowClose: true,
    animate: true,
    stagePadding: 10,
    stageRadius: 12,
    overlayOpacity: 0.62,
    popoverClass: 'ac-tour-popover',
    progressText: '{{current}} / {{total}}',
    nextBtnText: es ? 'Siguiente →' : 'Next →',
    prevBtnText: es ? '← Anterior' : '← Back',
    doneBtnText: es ? 'Finalizar ✓' : 'Finish ✓',
    steps: driveSteps,
    onPopoverRender: (popover, { state }) => {
      const total = validSteps.length;
      const cur = (state.activeIndex ?? 0) + 1;

      // Inject machined AC-01 hardware telemetry strip above title
      const oldMeta = popover.wrapper.querySelector('.ac-tour-meta');
      if (oldMeta) oldMeta.remove();
      const meta = document.createElement('div');
      meta.className = 'ac-tour-meta';
      meta.innerHTML =
        `<span class="ac-tour-code"><span class="ac-tour-led"></span>AC-01 // ${moduleLabel}</span>` +
        `<span class="ac-tour-step-tag">PASO ${String(cur).padStart(2, '0')}/${String(total).padStart(2, '0')}</span>`;
      if (!es) {
        meta.innerHTML =
          `<span class="ac-tour-code"><span class="ac-tour-led"></span>AC-01 // ${moduleLabel}</span>` +
          `<span class="ac-tour-step-tag">STEP ${String(cur).padStart(2, '0')}/${String(total).padStart(2, '0')}</span>`;
      }

      // Inject segmented hardware LED progress rail
      const oldRail = popover.wrapper.querySelector('.ac-tour-rail');
      if (oldRail) oldRail.remove();
      const rail = document.createElement('div');
      rail.className = 'ac-tour-rail';
      for (let i = 1; i <= total; i++) {
        const seg = document.createElement('span');
        seg.className = i < cur ? 'ac-tour-seg ac-tour-seg-done' : i === cur ? 'ac-tour-seg ac-tour-seg-cur' : 'ac-tour-seg';
        rail.appendChild(seg);
      }

      popover.wrapper.insertBefore(rail, popover.title);
      popover.wrapper.insertBefore(meta, rail);
    },
    onDestroyed: () => {
      markTourSeen(id);
      if (!finishedNormally) {
        const lbl = es ? TOUR_LABELS[id].es : TOUR_LABELS[id].en;
        toast.info(
          es
            ? `Tutorial de ${lbl} cerrado — vuelve a abrirlo cuando quieras en «Tutorial» o ⌘K.`
            : `${lbl} tour closed — reopen it anytime via "Tutorial" or ⌘K.`,
          { duration: 4000 },
        );
      }
    },
  });

  drv.drive();
}
