# Simulación de entrevistas (ensayo del guion)

> **Esto no es evidencia.** Las 15 personas son ficticias y sus respuestas las escribió la
> misma IA que diseñó las hipótesis, así que tienden a confirmarlas. Esta simulación **no
> cuenta** para el criterio de salida de la fase 0. Sirve para ensayar el
> [guion](guion-entrevistas.md), detectar preguntas flojas y preparar respuestas a las
> objeciones. Los resultados reales van en [registro.md](registro.md).

Fecha: 2026-11-29 · Demo usada en el bloque D: artifact «AgentCity · Demo» (modo demo, sin engine).

## Perfiles simulados

Siguen la mezcla del guion: 8 personas que trabajan solas o en equipos pequeños, 4 en empresa y 3 que construyen sus propios agentes.

| ID | Perfil | Agentes |
|---|---|---|
| S01 | Freelance full-stack, 6 años | Claude Code |
| S02 | Fundadora técnica de startup de 3 personas | Cursor, Claude Code |
| S03 | Indie hacker, apps móviles | Cursor |
| S04 | Dev backend en agencia pequeña | Claude Code, Codex |
| S05 | Estudiante de último año | Copilot, Gemini CLI |
| S06 | Consultor de datos, trabaja solo | Claude Code |
| S07 | CTO de startup de 8 personas | Cursor, Claude Code, Codex |
| S08 | Dev frontend freelance | Cursor |
| S09 | Ingeniera senior en banca | Copilot (por política, solo ese) |
| S10 | Tech lead en e-commerce mediano | Claude Code, Cursor |
| S11 | Plataforma interna en empresa SaaS | Claude Code, agentes propios |
| S12 | Dev en consultora grande | Copilot, Cursor |
| S13 | Construye agentes con LangGraph | LangGraph, Claude Code |
| S14 | Investigador aplicado, agentes con CrewAI | CrewAI, Codex |
| S15 | Mantiene un framework open source de agentes | SDK propio, Claude Code |

## Resultado de la simulación

✅ confirmada con episodio · ➖ sin evidencia · ❌ refutada

| ID | H1 Ver | H2 Controlar | H3 Aprender | H4 Varios | H5 Local | Compromiso | ¿Confirma? | Episodio o frase clave (ficticia) |
|---|---|---|---|---|---|---|---|---|
| S01 | ✅ | ✅ | ✅ | ➖ | ➖ | Instala | Sí | «Lo dejé 40 min y había reescrito la migración que no tocaba.» |
| S02 | ✅ | ➖ | ✅ | ✅ | ➖ | Correo | Sí | «Cada agente tiene su archivo de reglas y se contradicen.» |
| S03 | ➖ | ❌ | ✅ | ❌ | ➖ | Ninguno | No | «Leo el diff al final y listo; la ciudad es bonita pero no la necesito.» |
| S04 | ✅ | ✅ | ➖ | ✅ | ➖ | Instala | Sí | «Uso el modo sin permisos porque aprobar cada `ls` es insoportable.» |
| S05 | ➖ | ➖ | ➖ | ✅ | ➖ | Correo | No | Sin episodio concreto; le gusta la demo «para aprender». |
| S06 | ✅ | ✅ | ✅ | ❌ | ✅ | Instala | Sí | «Borró un CSV de un cliente; desde entonces no lo dejo solo.» |
| S07 | ✅ | ✅ | ✅ | ✅ | ✅ | Presenta a alguien | Sí | «No sé qué hace mi equipo con los agentes ni qué permisos les dan.» |
| S08 | ➖ | ➖ | ✅ | ❌ | ➖ | Ninguno | No | Repite errores de CSS, pero `.cursorrules` le basta. |
| S09 | ➖ | ✅ | ➖ | ❌ | ✅ | Ninguno | No | Le interesa, pero no puede instalar nada sin aprobación de seguridad. |
| S10 | ✅ | ✅ | ✅ | ✅ | ✅ | Correo | Sí | «Lo que corrigió un dev, el agente de otro lo vuelve a romper.» |
| S11 | ✅ | ✅ | ➖ | ✅ | ✅ | Instala | Sí | «Necesito auditoría de qué ejecutó cada agente; hoy son logs sueltos.» |
| S12 | ➖ | ➖ | ✅ | ✅ | ✅ | Correo | No | Episodio vago (más de 2 meses); compromiso débil. |
| S13 | ✅ | ✅ | ➖ | ✅ | ➖ | Instala | Sí | «Depurar un grafo de LangGraph a ciegas es lo peor de mi semana.» |
| S14 | ✅ | ➖ | ✅ | ✅ | ➖ | Correo | Sí | «Mis agentes CrewAI repiten el mismo error de API en cada ejecución.» |
| S15 | ✅ | ➖ | ➖ | ✅ | ✅ | Presenta a alguien | Sí | Quiere el formato de eventos como estándar para su framework. |

**Conteo simulado:** 10 de 15 «confirman». H1 (Ver) aparece en 10 y H3 (Aprender) en 9.
Ya se dijo arriba que esta cifra no tiene valor como evidencia; lo útil son los hallazgos de abajo.

## Qué enseña el ensayo sobre el guion

1. **H2 mezcla dos dolores distintos.** «Apruebo a ciegas» y «desactivé las confirmaciones
   porque molestan» piden soluciones opuestas (más control frente a menos fricción).
   → Separar la pregunta 7 en dos: *¿cuándo aprobaste algo sin leerlo?* y *¿qué
   confirmaciones has desactivado y por qué?*
2. **Falta medir el coste.** «Me pasó» no indica cuánto duele. → Añadir tras la pregunta 6:
   *¿cuánto tiempo te costó arreglarlo?* y *¿ha vuelto a pasar desde entonces?*
3. **La demo sesga si se enseña la ciudad 3D primero.** En la simulación la reacción fue
   «es bonita», no «lo necesito» (S03, S05). → En el bloque D, abrir en **Control**
   (aprobación y línea de tiempo) y dejar la ciudad para el final.
4. **Las personas de empresa no pueden aceptar «instalar».** S09 y S12 no comprometen
   nada por políticas de seguridad, no por falta de interés. → Añadir una prueba de
   compromiso para empresa: *¿me presentas a quien decide qué herramientas se aprueban?*
5. **H5 casi nunca sale espontáneamente** en quien trabaja solo, pero sí en empresa (S07,
   S09 a S11). → Analizar H5 por segmento, no en el total.
6. **Segmento más prometedor:** quien lidera equipos o construye agentes propios (S07, S10,
   S11, S13, S15). Aparecen H1 y H4 juntos, y piden auditoría y un estándar de eventos.
   → Si las entrevistas reales lo confirman, reorientar el mensaje del lanzamiento hacia
   «ver y auditar lo que hacen los agentes del equipo».
7. **Objeción que hay que preparar:** existe otro proyecto llamado `agentcity` en npm
   (una ciudad pixel generada a partir de la actividad del agente). Alguien preguntará
   si es lo mismo. Respuesta breve: aquel visualiza la actividad; este la controla
   (aprobaciones que bloquean de verdad, rebobinado y memoria verificada).

## Cambios propuestos al guion

Los puntos 1 a 4 de la lista anterior se aplican en [guion-entrevistas.md](guion-entrevistas.md)
en el mismo commit que este archivo.
