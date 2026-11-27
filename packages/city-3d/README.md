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
