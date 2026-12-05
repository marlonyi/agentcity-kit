---
"@agent-city/engine": minor
---

El engine usa `node:sqlite` (incluido en Node 22.13+) en lugar de `better-sqlite3`: sin módulos nativos que compilar al instalar. Si SQLite no está disponible, avisa de que los datos no se guardarán en vez de pasar a memoria en silencio.
