# Actores del sistema

## Contexto del caso

La Academia Preuniversitaria Sofía (sedes Hana, Urin y Central) toma sus exámenes de control en papel y publica los resultados recién el lunes siguiente. Los postulantes no tienen seguimiento de su progreso ni recomendaciones personalizadas de refuerzo, y su información se pierde al iniciar un nuevo ciclo de preparación.

El sistema virtualizará los simulacros de examen, mostrará la nota de forma inmediata, dará seguimiento al progreso del postulante y usará inteligencia artificial para recomendar un refuerzo académico personalizado.

Además, los docentes podrán subir sus separatas para que la inteligencia artificial proponga preguntas a partir de ellas, que el docente revisa y aprueba antes de pasar al banco de preguntas.

## Actores

| Actor | Funciones |
| --- | --- |
| **Postulante** | Rendir simulacros, consultar su nota de forma inmediata, ver su ranking general y por carrera, revisar su desempeño por curso y su evolución en el tiempo, y recibir recomendaciones de refuerzo académico. |
| **Docente** | Consultar las preguntas y temas con mayor tasa de error a nivel grupal, revisar reportes de desempeño, subir separatas y revisar y aprobar las preguntas que la inteligencia artificial genera a partir de ellas. |
| **Administrador** | Gestionar a los usuarios del sistema, registrar a los estudiantes (de uno en uno o con una carga masiva desde Excel), cargar y editar el banco de preguntas por curso, y exportar resultados y cuadro de méritos. Existen dos niveles: el administrador general y los administradores de sede (ver la sección siguiente). |
| **Servicio de Inteligencia Artificial** | Identificar los cursos débiles, generar la recomendación de refuerzo personalizada y proponer preguntas a partir del contenido de las separatas subidas por el docente. |

## Niveles del Administrador

Cada sede tiene sus propios estudiantes. El rol Administrador tiene dos niveles, según las sedes con las que trabaja.

| Nivel | Cuántos hay | Alcance | Funciones |
| --- | --- | --- | --- |
| **Administrador general** | Uno solo | Todas las sedes | Registrar y gestionar administradores y docentes; gestionar cursos; registrar estudiantes; consultar, desactivar y reactivar cuentas permitidas; crear, cerrar y consultar ciclos con estadísticas consolidadas o por sede; gestionar banco, reportes y catálogo global. |
| **Administrador de sede** | Varios en cada sede | Solo su sede | Gestionar estudiantes y docentes vinculados a su sede, consultar ciclos y sus propios datos académicos, y realizar operaciones de usuario limitadas a su sede. No administra ciclos ni acciones globales de cuenta o catálogo. |

Un administrador de sede no puede ver ni modificar usuarios o datos académicos de otras sedes. Hana, Urin y Central conceden los mismos privilegios de administrador de sede; el nombre Central no equivale al alcance general. El administrador general conserva el alcance global, administra ciclos y gestiona el catálogo común. Un docente tiene una sola cuenta y un curso principal, y puede quedar vinculado a una o más sedes; cada administrador de sede solo gestiona su vínculo local. Las cuentas las crea siempre un administrador.

## Adenda de responsabilidades por sede · planificación 2026-12

- **Administrador general:** supervisa información de todas las sedes y conserva facultades globales; no realiza el seguimiento cotidiano de entregas docentes. Continúa siendo el único que crea/cierra ciclos.
- **Administrador de sede:** gestiona exclusivamente su sede, supervisa entregas de preguntas, organiza/programa/publica sus simulacros y consulta resultados y analítica de su sede. Central no recibe atribuciones adicionales por su nombre.
- **Administrador general:** conserva la supervisión global y sus facultades administrativas; no se asigna seguimiento cotidiano de las entregas docentes, que corresponde al administrador de cada sede.
- **Docente:** conserva un curso principal y una cuenta; cada vínculo de sede tiene una responsabilidad académica de titular de teoría o seminarios/reforzamiento. Acceso y acciones dependerán de sede, curso y tipo de responsabilidad definidos en RF40 y decisiones pendientes.
### Responsabilidad revisada de planificación académica · 2026-12-08
Para el temario común, Administración General administra ciclo/semana/curso; Administración de Sede consulta y fija únicamente la fecha límite de su sede; el docente consulta su curso principal y sus vínculos vigentes. Esta responsabilidad no cambia el aislamiento por sede de preguntas, materiales, simulacros ni resultados.
