# Validación de la fase 0: guion de entrevistas

**Objetivo:** confirmar (o descartar) que quien programa con agentes de IA sufre el dolor
que AgentCity resuelve, antes de invertir en el lanzamiento de la fase 1.

**Criterio de salida de la fase 0:** 15 entrevistas completadas, con el dolor confirmado según
la regla de la sección 5.

## 1. Hipótesis a validar

| # | Hipótesis | La confirma… | La refuta… |
|---|---|---|---|
| H1 · Ver | No saben qué hace su agente mientras trabaja y eso les cuesta tiempo o errores. | Un episodio reciente concreto (p. ej. descubrió tarde que el agente tocó archivos que no debía). | «Leo el log y me basta», sin episodios. |
| H2 · Controlar | Aprobar o bloquear acciones hoy es incómodo: aprueban a ciegas o desactivan las confirmaciones. | Usan `--dangerously-skip-permissions`, «yolo mode» o aprueban sin leer. | Las confirmaciones nativas les sirven bien. |
| H3 · Aprender | El agente repite errores ya corregidos y explicarlos otra vez les frustra. | Mantienen a mano CLAUDE.md, `.cursorrules` o notas para que no se repita. | No lo perciben, o el archivo de reglas lo resuelve. |
| H4 · Varios agentes | Usan más de un agente y les falta una vista común. | Usan 2 o más agentes a la semana. | Usan uno solo y no piensan cambiar. |
| H5 · Local | Que los datos no salgan del PC es una condición para adoptarlo. | Lo mencionan sin que se les pregunte, o es política de su empresa. | Les da igual. |

## 2. A quién entrevistar

- Personas que usan a diario al menos un agente de código (Claude Code, Cursor, Codex,
  Gemini CLI, Copilot o un agente propio).
- Mezcla buscada: unas 8 personas que trabajan solas o en equipos pequeños, 4 en empresa y
  3 que construyen sus propios agentes.
- Dónde buscarlas: comunidades de Claude Code y Cursor, Discord o Slack de desarrollo,
  contactos propios. No entrevistar a más de 2 personas del mismo equipo.

## 3. Reglas de la entrevista

- De 30 a 40 minutos. **No mostrar AgentCity hasta el bloque D.**
- Preguntar por hechos pasados y concretos («¿la última vez que…?»), nunca por opiniones
  sobre el futuro («¿usarías…?»).
- No vender. Si la persona pregunta por el producto, se responde al final.
- Pedir permiso para tomar notas. No grabar sin consentimiento explícito.
- Anotar las frases literales que describen el dolor: son la mejor evidencia.

## 4. Guion

### A. Contexto (5 min)
1. ¿En qué trabajas y con qué agentes programas hoy? ¿Desde cuándo?
2. ¿Cuántas horas a la semana pasas trabajando con un agente?
3. ¿Usas más de uno? ¿Para qué usas cada uno? *(H4)*

### B. La última sesión larga (10 min)
4. Cuéntame la última vez que dejaste a un agente trabajar solo un buen rato. ¿Qué pasó?
5. ¿Cómo sabías lo que estaba haciendo mientras trabajaba? *(H1)*
6. ¿Alguna vez descubriste tarde que había hecho algo que no querías? ¿Qué fue? *(H1)*
   - ¿Cuánto tiempo te costó arreglarlo? ¿Ha vuelto a pasar desde entonces?
7. ¿Cuándo fue la última vez que aprobaste una acción del agente sin leerla? *(H2)*
8. ¿Qué confirmaciones has desactivado o saltas siempre? ¿Por qué? *(H2: distingue
   «quiero más control» de «quiero menos fricción»)*

### C. Errores repetidos y memoria (10 min)
9. ¿El agente repite errores que ya le corregiste? Dame el último ejemplo. *(H3)*
10. ¿Qué haces hoy para evitarlo (reglas, CLAUDE.md, notas, prompts)? ¿Funciona? *(H3)*
11. ¿Compartes ese conocimiento con tu equipo o entre agentes distintos? *(H3, H4)*
12. ¿Hay algo que no le dejarías ver a una herramienta en la nube? *(H5)*

### D. Reacción a la demo (5 a 10 min, solo al final)
13. Enseñar la demo web **empezando por Control** (línea de tiempo y puerta de aprobación),
    después Memoria y, al final, la ciudad 3D. Si se empieza por la ciudad, la reacción
    suele ser «es bonita» en vez de «lo necesito».
14. ¿Qué es lo primero que harías con esto? ¿Qué te sobra?
15. **Prueba de compromiso**, a elegir una: instalarlo ahora en su máquina, dejar su correo
    para la beta o presentar a alguien más que lo necesite. Para quien trabaja en una empresa
    que no le deja instalar: presentar a quien decide qué herramientas se aprueban.
16. Si pregunta por el otro proyecto «agentcity» de npm: aquel visualiza la actividad del
    agente; este la controla (aprobaciones que bloquean, rebobinado y memoria verificada).

## 5. Cuándo una entrevista confirma el dolor

Una entrevista **confirma el dolor** si se cumplen las dos condiciones:

1. Hay un episodio concreto y reciente (del último mes) que encaja con H1, H2 o H3.
2. La persona acepta al menos una prueba de compromiso del bloque D.

H5 (local) se analiza por segmento (solo / empresa / agentes propios), no en el total.
Antes de empezar, leer el ensayo en [simulacion.md](simulacion.md): no cuenta como
evidencia, pero recoge las objeciones previsibles.

**Fase 0 superada** si al menos **10 de las 15** entrevistas confirman el dolor y una misma
hipótesis (H1, H2 o H3) aparece en al menos 8 de ellas: esa hipótesis será el mensaje
principal del lanzamiento.

Si no se alcanza, revisar el posicionamiento antes de empezar la fase 1.

## 6. Después de cada entrevista

Rellenar una fila en [registro.md](registro.md) el mismo día, con nombres seudonimizados
(P01, P02…). No guardar en el repositorio nombres, correos ni empresas reales.
