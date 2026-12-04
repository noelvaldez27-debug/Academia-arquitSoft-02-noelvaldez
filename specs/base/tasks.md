# Tareas — Módulo 0: Base del proyecto

> Basado en: Sprint 2 (actividades 7 y 8) | Sprint 3 (entregable 4) | RC02, RC04, RC05, RC06, RC07, RC13 | ADR-001, ADR-002, ADR-012, ADR-013. Ruta: raíz del repositorio y `src/compartido/`
> Este módulo no tiene casos de uso propios: deja listo lo que todos los demás módulos necesitan.

- [x] 1. Inicializar el proyecto Node.js + TypeScript (package.json, tsconfig, carpetas src/modules/ y src/compartido/)
- [x] 2. Configurar Jest con TypeScript y reporte de cobertura
- [x] 3. Dockerfile del backend
- [x] 4. docker-compose.yml con el backend, PostgreSQL, Redis y RabbitMQ
- [x] 5. Configuración desde variables de entorno: `.env.example` documentado y `.env` en `.gitignore` (ningún secreto en el repositorio)
- [x] 6. Conexiones base a PostgreSQL, Redis y RabbitMQ en `src/compartido/infraestructura/`
- [x] 7. Servidor base con endpoint de salud (`/health`) y Swagger montado en `/api-docs`
- [x] 8. Puertos compartidos `ServicioIA` y `AlmacenArchivos` con sus adaptadores simulado (IA) y de disco local (archivos), según ADR-010 y ADR-012
- [x] 9. Workflow de GitHub Actions que instala, compila y ejecuta Jest con cobertura en cada push
- [x] 10. Crear `docs/despliegue.md` con el procedimiento para levantar el proyecto con `docker compose up`
- [x] 11. Verificar que `docker compose up` levanta todo sin configuración manual y que `/health` responde
- [x] 12. Fortalecer CI de Sprint 2 con PostgreSQL efímero `evalua_net_test` para integraciones que usan esquemas aislados/transacciones, compatibilidad Jest con el import dinámico del parser PDF, y artefactos de cobertura backend/frontend y reportes Playwright con retención de 7 días. Workflow YAML comprobado localmente; 8 suites/25 pruebas del corpus y dependencias relacionadas pasan con la opción requerida; E2E Banco 6/6. La ejecución de GitHub Actions requiere el próximo push autorizado; no se declara CI remota aprobada.
- [x] 13. Preparar las conexiones de PostgreSQL, Redis y RabbitMQ para TLS opcional en el despliegue cloud con validación de certificados; documentar variables y conservar los valores locales de Docker Compose. Evidencia (2026-12-03): 40 pruebas en 3 suites focalizadas, compilación backend y `docker compose config --quiet` aprobados; no se iniciaron contenedores ni conexiones externas.
- [x] 14. Agregar perfil de arranque Render supervisado para API y workers dentro del backend; conservar comandos independientes de Compose. Evidencia local: Jest 4/4, `npm run build`, `docker compose config --quiet` y `git diff --check` aprobados. Pendiente: desplegar y observar señales/consumo en Render; no realizado en esta tarea.
