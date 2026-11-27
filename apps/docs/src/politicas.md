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
