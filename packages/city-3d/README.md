# @agentcity/city-3d

Ciudad 3D low-poly (React Three Fiber + drei) que muestra a los agentes en vivo.

```tsx
import { City, agentsFromEvents } from '@agentcity/city-3d';
<City agents={agentsFromEvents(events)} pendingApprovals={2} lang="es" onSelectAgent={setSel} selectedAgentId={sel} />
```

- Estaciones en anillo por categoría (search, read, write, execute, test, plan, communicate, other).
  Cualquier categoría desconocida va a `other` (estación genérica).
- Torre de control central: baliza ámbar que parpadea con aprobaciones pendientes.
- Agentes instanciados (3 InstancedMesh: cuerpo, cabeza, halo), color por herramienta; idle vuelve a la plaza;
  halo ámbar = waiting, rojo = blocked/error, blanco = seleccionado; subagentes al 60 % junto al padre.
- `prefers-reduced-motion`: sin caminar ni parpadeo (teletransporte, baliza fija).
- Lista oculta para lectores de pantalla con el mismo contenido que la escena.

## Rendimiento

`frameloop="demand"`: solo se dibuja cuando cambian props o hay animación activa (agente caminando, halo
de espera o baliza con aprobaciones). En reposo, 0 frames. Sin sombras ni postprocesado; geometrías y
materiales compartidos; ~30 draw calls de escena + 3 para todos los agentes; `dpr` máx 1.5.

Cómo medir (antes y después de cada cambio):

1. `pnpm build` y abrir la web con 10 agentes simulados (eventos `step.start` alternando categorías).
2. Chrome DevTools > Rendering > "Frame Rendering Stats" (FPS) y Performance (grabar 10 s mientras caminan).
3. Draw calls: en consola, `__R3F` no es necesario; añade temporalmente `useThree(s => console.log(s.gl.info.render))`
   o usa la extensión Spector.js. Objetivo: <= 40 calls, 60 fps en gráfica integrada.
4. En reposo, Performance debe mostrar 0 frames de GPU (render bajo demanda).
