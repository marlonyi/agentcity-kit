# Servidor de equipo (autohospedado)

Opcional. Tu equipo ve a sus agentes en la ciudad **desde cualquier sitio**, con la cuenta de la empresa (SSO).
El servidor lo instalas **tú**, en tu máquina o tu nube; nada pasa por servidores de AgentCity. Cada PC decide si se
une: sin `agentcity sync join`, nada sale del PC.

## Qué se comparte

Lo mismo que la ciudad de equipo en red local: el **tipo de paso** (acción, categoría y estado), la herramienta, el
proyecto y el agente. **Nunca** comandos, rutas, contenido, planes, aprobaciones ni lecciones. El servidor vuelve a
reducir cada evento, **no guarda eventos en disco** (solo los últimos en memoria) y pone a cada persona el nombre que
le corresponde según su identidad SSO: nadie puede hacerse pasar por otro.

En el engine, lo que llega del servidor se ve en la ciudad y en la lista de sesiones en **solo lectura**: no se guarda,
no va a tu auditoría y no pasa por tus políticas.

## Instalar con Docker

1. Registra una aplicación OIDC en tu proveedor (Google Workspace, Okta, Microsoft Entra ID, Keycloak, Authentik…):
   - tipo *web*, con *redirect URI* `https://agentcity.tu-empresa.com/auth/callback`;
   - permisos (*scopes*) `openid email profile`.
2. Construye la imagen desde el repositorio:

   ```bash
   docker build -f packages/server/Dockerfile -t agentcity-server .
   ```

3. Usa `packages/server/docker-compose.example.yml`: pone el servidor detrás de **Caddy**, que obtiene el certificado
   HTTPS automáticamente. Rellena las variables y ejecuta `docker compose up -d`.

| Variable | Obligatoria | Ejemplo |
|---|---|---|
| `AGENTCITY_PUBLIC_URL` | sí | `https://agentcity.tu-empresa.com` (https; http solo en `localhost`) |
| `AGENTCITY_OIDC_ISSUER` | sí | `https://accounts.google.com` |
| `AGENTCITY_OIDC_CLIENT_ID` / `_CLIENT_SECRET` | sí / casi siempre | los de la aplicación OIDC |
| `AGENTCITY_ADMIN_EMAILS` | sí | `ana@tu-empresa.com,beto@tu-empresa.com` |
| `AGENTCITY_ALLOWED_DOMAINS` | sí (o la siguiente) | `tu-empresa.com` |
| `AGENTCITY_ALLOW_ANY_DOMAIN` | — | `1` para aceptar cualquier cuenta del proveedor (evítalo con Google) |
| `AGENTCITY_SERVER_DATA` | — | carpeta de datos (`/data` en Docker) |
| `AGENTCITY_SERVER_PORT` / `_HOST` | — | `8443` / automático |

Sin Docker: `npm install -g @agent-city/server` y `agentcity-server` (o `agentcity server start`) con las mismas variables.

## Unirse desde un PC

1. Entra en `https://agentcity.tu-empresa.com` con tu cuenta de la empresa.
2. En **Dispositivos**, crea un token para tu PC. Se muestra **una sola vez**.
3. En el PC:

```bash
AGENTCITY_SYNC_TOKEN=acs_… agentcity sync join https://agentcity.tu-empresa.com   # PowerShell: $env:AGENTCITY_SYNC_TOKEN="acs_…"
agentcity start              # "Sincronización con el servidor de equipo ACTIVA"
agentcity sync status        # en vivo · enviados · descartados
agentcity sync leave         # dejar de compartir
```

## Seguridad

- **Accesos.** Entrar es SSO por OIDC con PKCE, `state` ligado al navegador y `nonce`.
  - Solo entran correos **verificados** de los dominios permitidos.
  - Los administradores son los de `AGENTCITY_ADMIN_EMAILS`: nadie es administrador por entrar el primero.
- **Sesiones y dispositivos.**
  - Las sesiones web van en cookies firmadas (`HttpOnly`, `SameSite=Lax`, `Secure`). Al salir o desactivar a alguien
    se invalidan **todas** sus sesiones.
  - Cada PC tiene su **token de dispositivo**. El servidor solo guarda su `sha256`; se puede revocar y, al revocarlo, su
    conexión se corta en el momento.
- **Límites.** 100 eventos/s por persona, 3 conexiones por persona y 400 en total. El historial reciente solo está en
  memoria.
- **Auditoría de accesos** (entradas, tokens y altas/bajas): la ve el administrador en la página del servidor. De las
  personas rechazadas solo guarda el dominio.
- **Despliegue.** La imagen corre con un usuario sin privilegios. Sin HTTPS, el servidor solo escucha en `localhost`.

## API (`SERVER_PROTOCOL = 0.1`)

Ver [la especificación](/especificacion#servidor-de-equipo).
