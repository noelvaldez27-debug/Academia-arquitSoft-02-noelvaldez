# Atributos de calidad


| ID | Atributo de calidad | Escenario de calidad |
| --- | --- | --- |
| AC01 | **Rendimiento** | El postulante debe ver su nota individual en pocos segundos tras enviar su examen, aunque el ranking general del simulacro tarde algunos minutos en procesarse. |
| AC02 | **Disponibilidad** | El sistema debe permanecer disponible casi al 100% durante las horas críticas de cada simulacro o examen oficial, para las tres sedes. |
| AC03 | **Escalabilidad** | El sistema debe soportar 5,000 conexiones simultáneas en un simulacro masivo y crecer en número de sedes y matrícula sin requerir un rediseño mayor. En el Sprint 2 este atributo se valida con pruebas de carga en k6, simulando progresivamente hasta 2,000 usuarios virtuales concurrentes. |
| AC04 | **Seguridad** | Los datos personales y académicos de los postulantes deben estar protegidos mediante cifrado y control de acceso por rol (postulante, docente y administrador). |
| AC05 | **Mantenibilidad** | El sistema debe permitir incorporar nuevas sedes o módulos sin afectar los ya existentes. |
| AC06 | **Usabilidad** | La interfaz de resultados, ranking, gráficos y recomendaciones debe ser sencilla y comprensible para personas poco familiarizadas con la tecnología. Para la administración, los listados, filtros y diálogos deben diferenciar estado de cuenta, matrícula y sede; las validaciones humanas siguen siendo necesarias. |
| AC07 | **Resiliencia ante conectividad intermitente** | Si se pierde la conexión durante el examen, las respuestas deben conservarse en el dispositivo y enviarse automáticamente al recuperar la conexión, sin pérdida de información. |
| AC08 | **Eficiencia de costos** | El sistema debe operar con infraestructura mínima en días regulares y escalar solo durante los picos de uso, reduciendo el costo de cómputo. |
| AC09 | **Usabilidad y transferencia acotada del padrón** | Con 2,000 estudiantes sintéticos disponibles, el listado debe permitir recorrer páginas de 10, 15, 25, 50 o 100 elementos (15 por defecto), ordenadas en PostgreSQL por nombre completo ascendente e ID como desempate, con búsqueda y filtros aplicados en el servidor y total autorizado exacto. La tabla tiene altura limitada, desplazamiento interno, cabecera fija y paginación visible debajo. Esta comprobación funcional no acredita concurrencia ni rendimiento bajo carga. Las ventanas de gestión deben admitir teclado, foco visible y uso en pantallas pequeñas. |

## Revisión de atributos para documentos de preguntas y cuadernillos · planificación

| ID | Atributo de calidad | Escenario añadido |
| --- | --- | --- |
| AC10 | Integridad, confidencialidad y fidelidad del contenido de evaluación | Un documento recibido para un simulacro conserva su original, curso/sede/autoría y versión; errores de extracción o clave se identifican para revisión antes de publicar. Ninguna respuesta o clave llega a postulantes ni al cuadernillo imprimible. La aceptación debe medir cobertura y fidelidad en un corpus sintético aprobado antes de fijar umbrales; AC10 no acredita que una IA lea documentos sin errores. |

Adenda de validación reproducible (2026-12-01): el corpus local debe contener DOCX y PDF completamente sintéticos con texto, fórmulas, tablas y al menos una imagen incrustada. Se informarán por tipo de elemento la presencia/ausencia extraída, su asociación a la propuesta y la corrección requerida; una imagen solo se asocia automáticamente cuando el orden del documento lo permite sin ambigüedad. La respuesta correcta seguirá nula hasta la validación explícita del docente. Reportar conteos de casos correctos, omitidos y advertidos por tipo; no convertir la muestra sintética pequeña en porcentaje de fidelidad ni declarar AC10 aprobada sin revisión representativa del corpus y umbral acordado.

AC04 continúa rigiendo permisos y datos personales; AC05, separación modular y migraciones seguras; AC06 requiere evaluación humana. AC03 permanece pendiente de evidencia de carga real autorizada. Ninguna prueba automatizada documental sustituye esas validaciones.

### Adenda aprobada de medición cuantitativa de AC01 · 2026-12-03

El escenario cualitativo original de AC01 («pocos segundos» para la nota individual y «algunos minutos» para el ranking general) se conserva como requisito funcional. Para la campaña de alta concurrencia de Sprint 2, el usuario aprobó la versión `rendimiento-v2-2026-12-03`: p95 de REST habitual ≤4 000 ms, guardado de respuesta ≤3 000 ms, cierre a nota ≤10 000 ms y consulta de ranking ≤5 000 ms. Se mantienen 2 000 VU como máximo de la campaña, errores técnicos <1 %, checks 100 %, conciliación 100 % e invariantes de cero respuestas/notas duplicadas o perdidas. Son límites de aceptación bajo la carga escalonada, no objetivos recomendados para el uso rutinario ni una afirmación de capacidad ya alcanzada. No se altera AC03 (5 000 conexiones objetivo; Sprint 2 mide hasta 2 000 VU).

Esta es una enmienda cuantitativa aprobada a nivel de proyecto; no sustituye ni se atribuye al texto original del docente, que no fijaba números de latencia. Los resultados anteriores conservan versión, umbrales y clasificación de su ejecución original.
