# Tareas · Validación del Sprint 2

- [x] 1. Analizar impacto de los ajustes y documentar reglas, dependencias y decisiones requeridas.
- [x] 2. Preparar el guion escalonado de k6 y su procedimiento sin ejecutar carga.
- [x] 3. Resolver las decisiones RF21, ciclos, credenciales provisionales y habilitación histórica.
- [x] 4. Implementar y validar recuperación, sesiones y archivado autorizado (CA-VS01–02).
  - [x] 4a. Validar versión de sesión, credenciales provisionales, entrega y archivado coordinado.
  - [x] 4b. Recuperar por DNI y por Excel explícito, con vinculación al ciclo y conservación histórica.
- [x] 5. Implementar y validar ciclo mínimo, padrón, HU11 y compatibilidad histórica (CA-VS02–04).
- [x] 6. Verificar arquitectura y contratos, corregir divergencias demostradas y consolidar evidencias API (CA-VS05).
- [x] 7. Ejecutar pruebas controladas de PostgreSQL, Redis y recuperación y actualizar AC01–AC08 (CA-VS05).
- [ ] 8. Solicitar autorización separada para la campaña masiva y registrar las conclusiones tras su ejecución autorizada.
  - [x] 8a. Adaptar el guion y plan a los ciclos, la habilitación y la conciliación del padrón.
  - [x] 8b. Ejecutar humo autorizado y conservar evidencias.
  - [x] 8c. Ejecutar y registrar el primer escalón de 50 VU conforme al criterio de parada.
  - [x] 8d. Perfilar los incumplimientos de AC01 en condiciones comparables.
  - [x] 8e. Aplicar optimizaciones puntuales justificadas y ejecutar regresión.
  - [x] 8f. Revalidar humo y 50 VU; detener el escalado conforme a los umbrales.
  - [x] 8g. Comparar pools de 10 y 20 y perfilar la autenticación por separado.
  - [x] 8h. Revalidar la configuración elegida sin perfilado. Humo de 3 VU conforme y 50 VU fuera de los límites de REST y registro.
  - [ ] 8i. Resolver el incumplimiento de AC01 y completar los escalones restantes con autorización. Conservar el criterio de parada en 50 VU.
  - [x] 8j. Corregir lectura de etiqueta Compose en PowerShell para evitar parsing de la clave con puntos, manteniendo verificación de proyecto, red interna, puertos deshabilitados y proveedores simulados. Parser PowerShell y extracción JSON sintética aprobados. Revisión posterior de reglas: `preparar-humo.cjs` exige simulacro sintético preconfigurado por sede, con ventana abierta y preguntas seleccionadas por flujo oficial; genera postulantes de una sola sede y DNIs distintos entre sí. `generar-dashboard.mjs` produce SVG/HTML sin dependencias desde `resumen.json` y `recursos.txt`; se generó `docs/evidencias/campana-k6/dashboard-historico.html` con las evidencias reales conservadas de 3 y 50 VU, y el escáner de secretos pasó. Node syntax y parser PowerShell aprobados; ejecución real Docker/k6 sigue pendiente.
  - [x] 8k. Alinear la preparación con `ADMIN_SINTETICO_*` (credenciales `.invalid` validadas y transmitidas al contenedor), crear ciclos con fechas vigentes y verificar simulacro abierto, sede coincidente y preguntas antes de preparar estudiantes. Node `--test`: 3/3 aprobadas; `node --check` en preparador, utilidades, guion k6 y generador HTML; parser PowerShell aprobado. No se ejecutó preparación HTTP real, Docker ni campaña; la comprobación en entorno aislado se agrupa con el escalón autorizado. Las verificaciones de aislamiento originales permanecen intactas.

Registro de 8i (26 de noviembre de 2026). Humo de 3 VU conforme y 50 VU con fallo de REST habitual. Conciliación completa en ambos. La revalidación acotada terminó y los escalones superiores siguen pendientes. Consultar la evidencia de Sprint 2 antes de proponer otro ensayo.

## Planificación de contratos y pruebas funcionales
- [ ] 9. Tras estabilizar OpenAPI de las adendas por sede, preparar colección Postman versionada por Autenticación, Usuarios, Banco, Rendición, Resultados, Ranking/Reportes, Analítica y Seguridad; usar variables, autenticación encadenada, cargas sintéticas, casos positivos/negativos y validación de HTTP/respuestas/permisos entre sedes. No incluir credenciales/tokens reales. Evaluar ejecución automatizada solo con contratos definitivos; esta tarea no crea aún la colección.
- [x] 10. Definir corpus sintético reproducible para documentos y cuadernillo. Casos: PDF generado en memoria con pregunta, cinco alternativas y una línea de clave; texto incompleto/ambiguo; DOCX sintético cubierto por `extractor-docx.adapter.test.ts`; cuadernillo PDF con clave centinela que no debe salir. Criterios: no usar PII; clave documental no se copia a la respuesta; faltantes quedan pendientes de validación; error sin contenido interno; alcance por sede verificado por pruebas del repositorio; `ServicioIASimulado` permanece en el flujo separado de materiales/separatas y no se llama para documentos confidenciales de examen. Evidencia local: corpus + procesamiento + separatas/IA simulada + extracción DOCX + PDF/cuadernillo + repositorio/alcance, 8 suites/25 pruebas PASS. No se fija umbral porcentual de fidelidad ni se cierra AC10: la composición requiere validación representativa y los visuales incrustados no se miden con este corpus inicial. Sin Gemini real.

La colección Postman de la tarea 9 se generará solo cuando OpenAPI de los módulos afectados refleje reglas aprobadas. La planificación incluye autenticación, encadenamiento seguro de variables, archivos sintéticos, códigos/esquemas, casos negativos, aislamiento entre sedes y trazabilidad RF/CA; no se versionan secretos. Esta adenda no crea la colección ni ejecuta pruebas.

La instrucción maestra vigente excluye Postman; task9 se conserva en el historial como fuera de alcance por esa decisión. `npm audit --omit=dev --json` no pudo consultar el registro (DNS `ENOTFOUND registry.npmjs.org`), por lo que no se obtuvo un resultado actual de vulnerabilidades.

- [x] 11. Extender el corpus sintético AC10 con DOCX/PDF que contienen imagen, tabla y fórmula; registrar cobertura observada por tipo sin establecer porcentaje. DOCX prueba tabla e imagen incrustada y conserva fórmula textual. PDF prueba la asociación solo con pregunta única; en una página ambigua la propuesta muestra una advertencia y no asigna la imagen. Clave siempre nula y estado pendiente. Jest focalizado 3 suites/10 PASS. AC10 sigue abierta hasta una evaluación humana representativa y acuerdo del umbral.

- [x] 12. Resolver las regresiones confirmadas en CI #46807074607 sin debilitar controles: 401 en OpenAPI, Clean Architecture y navegación/flujo académico E2E por rol. Evidencia local: Backend 3 suites/8 PASS; Playwright Chrome 12/12 PASS (escritorio/móvil); builds backend/frontend PASS. El CI de origen tuvo 2/2 fallos Jest y 6/34 E2E. Corrección publicada en `6e5348b`; CI #46810685958 terminó `success` en ambos jobs: compilación, `test:cov`, PostgreSQL efímero, verificación k6, Jest frontend y Playwright PASS; artifacts de cobertura/reporte subidos. Se conserva el historial del CI fallido y AC03/06/10 siguen pendientes.
