# Privacidad y seguridad

## Local primero

- El engine escucha solo en `127.0.0.1`; ningún dato sale del PC salvo que actives la sincronización.
- Datos en `~/.agentcity/`: `memory.db`, `replays/`, `config.json`, `backups/`.

## Filtro de secretos

`redactSecrets` y `redactDeep` (de `@agentcity/spec`) se aplican antes de guardar o mostrar eventos. Detectan, entre otros: claves de Anthropic y OpenAI, tokens de GitHub, claves de AWS y Google, tokens de Slack, JWT, claves privadas PEM, cabeceras `Bearer`/`Basic`/`Token`, credenciales en URLs (`postgres://usuario:clave@...`), asignaciones tipo `API_KEY=...` o `PASSWORD=...` y flags `--password`, `--token`, `--api-key`, `--secret`. `isSecretPath` reconoce `.env*` (salvo `.example`/`.sample`/`.template`), `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa` y similares, y `credentials(.json)`.

El proxy nunca registra cabeceras ni cuerpos, y el hook de Cursor no envía contenido de archivos ni salidas de herramientas.

## CORS y WebSocket

Las peticiones con cabecera `Origin` solo se aceptan desde orígenes permitidos (si no, `403`); lo mismo para el WebSocket. Permitidos: el propio origen del engine, los listados en `AGENTCITY_ALLOWED_ORIGINS` (separados por comas) y, fuera de producción, `http://localhost:3000` y `http://127.0.0.1:3000`. `agentcity start` arranca en modo producción.

## Backups

`init` hace backup antes de tocar cualquier configuración ajena; `uninstall` la restaura exactamente.

## Nunca romper al agente

Si el engine no está corriendo, los hooks salen en menos de 50 ms (timeout de conexión de 40 ms), sin bloquear y sin error visible.
