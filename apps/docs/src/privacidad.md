# Privacidad y seguridad

## Local primero

- El engine escucha solo en `127.0.0.1`; ningún dato sale del PC salvo que actives la sincronización.
- Datos en `~/.agentcity/`: `memory.db`, `replays/`, `config.json`, `backups/`.

## Filtro de secretos

`redactSecrets` y `redactDeep` (de `@agent-city/spec`) se aplican antes de guardar o mostrar eventos. Detectan, entre otros: claves de Anthropic y OpenAI, tokens de GitHub, claves de AWS y Google, tokens de Slack, JWT, claves privadas PEM, cabeceras `Bearer`/`Basic`/`Token`, credenciales en URLs (`postgres://usuario:clave@...`), asignaciones tipo `API_KEY=...` o `PASSWORD=...` y flags `--password`, `--token`, `--api-key`, `--secret`. `isSecretPath` reconoce `.env*` (salvo `.example`/`.sample`/`.template`), `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa` y similares, y `credentials(.json)`.

El proxy nunca registra cabeceras ni cuerpos, y el hook de Cursor no envía contenido de archivos ni salidas de herramientas.

## CORS y WebSocket

Las peticiones con cabecera `Origin` solo se aceptan desde orígenes permitidos (si no, `403`); lo mismo para el WebSocket. Permitidos: el propio origen del engine, los listados en `AGENTCITY_ALLOWED_ORIGINS` (separados por comas) y, fuera de producción, `http://localhost:3000` y `http://127.0.0.1:3000`. `agentcity start` arranca en modo producción.

## Backups

`init` hace backup antes de tocar cualquier configuración ajena; `uninstall` la restaura exactamente.

## Nunca romper al agente

Si el engine no está corriendo, los hooks salen en menos de 50 ms (timeout de conexión de 40 ms), sin bloquear y sin error visible.

## Ciudad de equipo (opcional)

Desactivada por defecto. `agentcity start --team [--team-name N] [--team-port P]` abre un servidor aparte en tu red local
que comparte, con un token nuevo en cada arranque, **solo** esto de tus eventos: tipo de evento, hora, herramienta,
id y proyecto de la sesión, id y rol del agente, y del paso su acción (`Bash`, `Edit`…), categoría y estado.

**Nunca** se comparten comandos ni rutas (`target`), resúmenes, `cwd`, planes, aprobaciones ni lecciones, ni lo que
recibes de otros compañeros.

Para seguir a alguien: `agentcity team add "<enlace>"` (el enlace lo ve tu compañero al arrancar), y `agentcity team list`
o `agentcity team rm <nombre>`. Los enlaces se guardan en `~/.agentcity/config.json`, solo legible por tu usuario.
Lo recibido se muestra en la ciudad y en la lista de sesiones, en solo lectura, y **no** se guarda en `memory.db`, no va a
la auditoría y no pasa por tus políticas.

Es HTTP sin cifrar: úsalo solo en redes de confianza. En Windows, el firewall puede preguntar la primera vez; permítelo en
redes **privadas**.
