# @agentcity/city-3d

Ciudad 3D low-poly (React Three Fiber + drei) donde cada agente es un personaje que camina, trabaja y reacciona.

```tsx
import { City, agentsFromEvents } from '@agentcity/city-3d';
<City agents={agentsFromEvents(events)} pendingApprovals={2} lang="es" onSelectAgent={setSel} selectedAgentId={sel}
      focusAgentId={sel /* opcional: la cámara lo sigue */} timeOfDay="auto" />
```

## Props nuevas (opcionales)

- `focusAgentId?`: modo enfoque, la cámara sigue suavemente al agente. Sin ella, al seleccionar un avatar aparece
  el botón "Seguir agente / Ver ciudad".
- `timeOfDay?: 'auto' | 'day' | 'night'` (por defecto `auto`, según la hora local, con amanecer/atardecer suaves).

## Campos nuevos de `CityAgent` (opcionales)

- `action?`: herramienta del paso (Read, Edit, Bash…); da verbos precisos al bocadillo.
- `lastStatus?: 'ok' | 'error' | 'blocked'`: resultado del último paso terminado (matraces verdes/rojos, "¡Hecho!").
- `startedAt?`: ISO del inicio del paso actual.

`agentsFromEvents` los rellena. Sin ellos la ciudad funciona igual (se usa la categoría).

## Qué se ve

- Avatares articulados (cabeza con ojos que parpadean, torso, brazos y piernas con codo/rodilla), uniforme por
  herramienta y accesorio por rol: director (gorra + portapapeles), coder (auriculares), tester (bata y gafas),
  reviewer (gafas + lupa), researcher (sombrero + mochila). Nombre flotante clicable.
- Animaciones procedurales: caminar, respiración, giro hacia el destino, salto al terminar bien, rascarse la cabeza
  con humo gris en error, mano levantada y "?" ámbar esperando aprobación (en cola ante la torre), candado rojo si
  está bloqueado.
- Estaciones con actividad propia: biblioteca (radar y páginas), archivo (cajón y carpetas), taller (martillo,
  chispas y bloque que crece), fábrica (palanca, engranajes, cinta y humo), laboratorio (matraces que burbujean,
  verdes/rojos según resultado), torre de planos (plano que se despliega), antena (ondas y nota), kiosco genérico
  (cartel giratorio; toda categoría desconocida va aquí). Ventanas iluminadas cuando están activas.
- Calles: anillo + radios + avenida a la plaza y la torre; los avatares siguen las calles (`routeBetween`) y dejan
  huellas que se borran. Los subagentes salen de la torre (sobre volando desde el padre) y vuelven al padre al
  terminar entregándole un sobre.
- Torre de control con faro giratorio que se vuelve ámbar con aprobaciones pendientes.
- Césped, árboles, farolas, fuente, nubes lentas, día/noche.
- Bocadillos en es/en ("Editando src/cart.ts", "Running npm test", "Buscando 'rounding'"), recortados a 42
  caracteres y pasados por `redactSecrets`; aparecen y se desvanecen (fijos en espera/bloqueo/error).

## Rendimiento

- `frameloop="demand"`: se pide frame solo mientras hay animación visible (alguien caminando o trabajando,
  aprobaciones pendientes, huellas, sobres o cámara moviéndose). Ciudad en reposo: 0 frames. Estaciones, nubes y
  respiración en reposo nunca piden frames propios.
- Geometrías unitarias y materiales por color compartidos por toda la escena; árboles, farolas, nubes y huellas
  instanciados (1 draw call por grupo). Sin sombras reales (sombras "blob"), sin postprocesado, `dpr` máx 1.5.
- Avatares: 7 mallas fusionadas por avatar (torso, cabeza, ojos, cada brazo, cada pierna) con vertex colors y un
  único material compartido (`avatarModel.ts` + `mergeParts`); geometrías cacheadas por aspecto. Sombras blob de
  todos los avatares en 1 InstancedMesh. Codos/rodillas se pliegan en el giro del segmento.
- Edificios y suelo: `<Bake>` fusiona en tiempo de ejecución las piezas estáticas (1-2 draw calls por edificio);
  las piezas con `name` siguen vivas para animarse.
- Recuento (test `drawcalls.test.tsx`, sin frustum culling): ciudad vacía 39, con 10 agentes 123 (< 150).
  Antes: 164 de escena + ~36 por avatar (~525 con 10 agentes).
- Prop `debugStats` muestra draw calls, triángulos y fotogramas/s reales (`gl.info.render`).
- `prefers-reduced-motion`: sin caminar (se coloca directamente en su sitio), sin parpadeo, poses fijas, el faro no gira.

## Accesibilidad

Lista oculta para lectores de pantalla con el mismo estado (rol, herramienta, estado, lugar, bocadillo). Etiquetas
HTML en capa propia (portal) para no romper al desmontar.

## Temas de ciudad (`theme`)

```tsx
<City agents={agents} theme="isla" quality="auto" timeOfDay="day" />
```

Temas incluidos: `pueblo` (por defecto), `neon`, `isla`, `invierno`. Un id desconocido o un tema inválido usa
`pueblo`; una forma de edificio desconocida usa el edificio clásico; nunca rompe la escena.

Un tema es **datos JSON** (base del futuro marketplace de ciudades y personajes). Solo `id` y `name` son
obligatorios; el resto se completa con `pueblo`:

```jsonc
{
  "id": "desierto",                        // slug: a-z, 0-9, guiones
  "name": { "es": "Desierto", "en": "Desert" },
  "palette": {
    "sky":    { "day": "#f2d8a7", "night": "#1b1530" },   // fondo y niebla (se interpola con la noche)
    "ground": { "day": "#e8c88a", "night": "#5a4a30" },
    "road":   { "day": "#c9a36b", "night": "#4a3c2a" },
    "roadGlow": "#000000",                 // opcional: calles que brillan de noche
    "roadLine": "#fff3d6", "roadLineGlow": false,
    "plaza": "#f0dcb0", "pad": "#dcc08a",
    "hemi": { "day": "#fff4e0", "night": "#6f86c0" },
    "lamp": "#ffe7a3", "lampGlow": "#ffd98a", "cloud": "#ffffff",
    "water": { "day": "#2fa7c9", "night": "#0d3550" }, "beach": "#efd9a0",  // opcional: convierte el suelo en isla
    "windowOn": "#ffd98a", "windowOff": "#2b3240",
    "tower": { "a": "#f4f1ea", "b": "#d9534f", "base": "#e9e4da" },
    "walls":   { "search": "#e9e2d0", "read": "...", "other": "..." },   // pared por categoría
    "accents": { "search": "#5b8def" },                                  // tejado/cartel por categoría
    "minNight": 0                           // 0..1: el tema nunca es más "de día" que esto
  },
  "buildings": { "read": "hut", "other": "igloo" },   // forma por categoría (ids registrados)
  "decor": {
    "tree": "conifer",                      // conifer | round | palm | neon | none
    "trees": 34, "trunk": "#7a5233", "crown": "#4f8a4a", "crown2": "#63a35a", "crownGlow": false,
    "clouds": true, "particles": "none",    // none | snow
    "fountain": true                        // false = muñeco de nieve en la plaza
  },
  "uniforms": { "*": { "trim": "#c0392b" }, "codex": { "shirt": "#10a37f" } }  // opcional: uniformes por herramienta
}
```

API: `registerCityTheme(json)` (valida con `validateCityTheme` y lanza con la lista de problemas),
`getCityTheme(id)`, `listCityThemes()`, `resolveCityTheme(idOrTheme)`, `completeCityTheme(partial)`.

Formas de edificio (`buildings`): las clásicas `library`, `archive`, `workshop`, `factory`, `lab`, `blueprint`,
`antenna`, `kiosk` (edificio completo) y los cuerpos `hut`, `igloo`, `neonTower`. Un *cuerpo* sustituye solo la casa:
los accesorios de trabajo de la categoría (pilas de libros, cinta, matraces...) se mantienen. Las formas son el único
código de un tema y se registran por id: `registerBuildingShape('pagoda', { kind: 'body', C: Pagoda, anim? })`, donde
`C` recibe `{ on, result, wall, accent }` y dibuja con `GEO` y materiales compartidos (se fusiona con `<Bake>`).

## Modo ahorro (`quality`)

`quality?: 'auto' | 'high' | 'saver'` (por defecto `auto`).

- `saver`: `dpr` 1, sin antialias, sin nubes, huellas, halos de farolas ni copos; mitad de árboles y de marcas viales;
  los accesorios de las estaciones no se animan; cabeza y ojos en una sola malla (sin parpadeo); tope de 30 fps
  mientras hay animación (se envuelve `invalidate`; en reposo siguen siendo 0 frames).
- `auto`: elige `saver` con gráfica débil (`WEBGL_debug_renderer_info`: SwiftShader, llvmpipe, Intel HD antiguas,
  Mali/Adreno/PowerVR de gama baja), ≤2 núcleos o ≤2 GB, ≤4 núcleos y ≤4 GB a la vez, Save-Data, o batería <20 % sin
  cargar. Lógica pura en `chooseQuality(pref, probe)`.
- Draw calls (test, 10 agentes): alta 123 (neón 127); ahorro 109-115 según tema (límite del test: <120).
