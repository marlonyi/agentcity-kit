# Políticas y aprobaciones

Cada `PreToolUse` (o equivalente) llega a `POST /hooks/pre-tool`. El engine evalúa las políticas en orden: **gana la primera política activa** cuyos patrones `action`, `category` y `target` coinciden. Sin coincidencia, `allow`.

- `allow`: la acción sigue.
- `deny`: el agente queda bloqueado de verdad.
- `ask`: se crea una aprobación pendiente que se resuelve desde la interfaz, con `agentcity approve|deny <id>` o por WebSocket. Si nadie decide en 5 minutos (`APPROVAL_TIMEOUT_MS`), se aplica la acción por defecto.

## Formato `Policy`

```ts
type Policy = {
  id: string;
  description?: string;
  action?: string;    // regex sobre el nombre de la herramienta (sin distinguir mayúsculas). Omitido = cualquiera
  category?: string;  // regex sobre step.category
  target?: string;    // regex sobre el destino (archivo, comando, URL); si falta, sobre step.summary
  decision: 'allow' | 'deny' | 'ask';
  enabled?: boolean;
};
```

Protecciones: un patrón de más de 500 caracteres o una regex inválida nunca coinciden, y el valor se trunca a 4096 caracteres antes de compararlo. Las políticas se guardan en `~/.agentcity/config.json` (clave `policies`).

## Políticas por defecto

| id | Decisión | Qué cubre |
|---|---|---|
| `ask-secret-paths` | `ask` | Escribir, ejecutar o testear sobre archivos secretos: `.env` (salvo `.example`, `.sample`, `.template`), `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa`/`id_ed25519`/`id_ecdsa`/`id_dsa`, `credentials(.json)` |
| `ask-dangerous-commands` | `ask` | Comandos destructivos: `rm -rf`, `git push --force`, `git reset --hard`, `git clean -f`, `drop table/database/schema`, `truncate table`, `mkfs`, `dd if=`, fork bomb, `chmod -R 777`, `Remove-Item -Recurse -Force`, `rd /s`, `format C:` |
| `default-allow` | `allow` | Todo lo demás |

## Ejemplos de CLI

```bash
agentcity policy list
agentcity policy add --decision deny --action "^Bash$" --target "curl .*[|] *sh" --description "Sin curl | sh"
agentcity policy add --decision ask --category "^write$" --target "package[.]json$"
agentcity policy rm <id>
```

## Aprobar desde el móvil

Desactivado por defecto. Para aprobar o denegar desde el teléfono, conectado a la misma red Wi-Fi que el PC:

```bash
agentcity start --mobile                 # puerto libre al azar
agentcity start --mobile-port 47999      # puerto fijo
```

La terminal muestra un código QR y el enlace. Al abrirlo en el móvil se ven solo las acciones que esperan decisión, con botones **Permitir** y **Denegar**. La decisión queda registrada en la auditoría como `by: mobile`.

Seguridad:

- Es un servidor aparte. El motor sigue escuchando solo en `127.0.0.1`; la página móvil **no** da acceso a eventos, memoria, políticas ni hooks.
- Cada arranque genera un token aleatorio de 32 bytes que va en el QR (en el `#` del enlace, que el navegador no envía al servidor). Sin él, la API responde 401; tras 10 intentos fallidos se bloquea un minuto.
- Es HTTP sin cifrar: úsalo solo en redes de confianza (casa u oficina), no en una Wi-Fi pública.
- En Windows, la primera vez el firewall puede preguntar si Node.js puede aceptar conexiones de la red: hay que permitirlo en redes **privadas** para que el móvil llegue.

## Paquetes de políticas (marketplace)

```bash
agentcity pack search                 # catálogo oficial (viaja con el CLI: funciona sin internet)
agentcity pack install git-cuidadoso  # muestra cada política y pide confirmación
agentcity pack install ./mi-pack.json # o un archivo propio
agentcity pack install https://…      # o una URL https, solo si la pides (máx. 256 KB, sin redirecciones)
agentcity pack list | remove <id>
```

Catálogo oficial: **git-cuidadoso** (pide permiso para `push --force`, `reset --hard`, `clean -f`, `rebase` y borrar
ramas) y **produccion-segura** (pide permiso para `terraform apply/destroy`, `kubectl`, `helm` y despliegues; bloquea
`DROP DATABASE`).

Reglas de seguridad:

- Un paquete de políticas **solo puede endurecer**: cada política debe ser `deny` o `ask`; un `allow` hace que se rechace.
- Sus políticas se evalúan **después** de las tuyas: si una política tuya con condiciones coincide, gana la tuya. Un
  `allow` general **sin condiciones** (como `default-allow`, el último de las políticas por defecto) no cuenta como
  opinión: los paquetes se evalúan antes que él. En la auditoría y en las aprobaciones aparecen como
  `pack:<paquete>:<política>`.
- Un paquete de tema no puede sustituir los temas integrados (`pueblo`, `neon`, `isla`, `invierno`).
- Los paquetes del catálogo se comprueban con su `sha256`. Se guardan en `~/.agentcity/packs/<id>.json`; el motor los
  recarga al instalar o quitar (o al siguiente `agentcity start`).

Formato (`agentcityPack: 1`): `kind` (`policies` o `theme`), `id` (minúsculas y guiones), `name`, `version` (`1.0.0`),
`description`, `author` y `license` opcionales, y `policies` (formato `Policy`) o `theme`.
