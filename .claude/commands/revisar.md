---
description: Revisión completa antes de commit usando el subagente revisor
---

Usa el subagente `revisor` para revisar los cambios actuales contra main.
Después corrige los problemas graves que encuentre, vuelve a ejecutar
`pnpm lint && pnpm typecheck && pnpm test` y propón un mensaje de commit
en formato Conventional Commits. No hagas commit hasta que yo lo apruebe.
