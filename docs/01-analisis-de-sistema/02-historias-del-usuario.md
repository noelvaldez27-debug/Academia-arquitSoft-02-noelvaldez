# Historias de usuario

| ID | Historia de usuario |
| --- | --- |
| HU01 | Como administrador, quiero registrar estudiantes con su nombre, DNI, sede y carrera, para contar con un padrón centralizado de la academia. |
| HU02 | Como administrador, quiero que el sistema genere automáticamente las credenciales de cada postulante, para que puedan ingresar sin gestionar su propio registro. |
| HU03 | Como administrador, quiero cargar y editar el banco de preguntas por curso, para preparar los simulacros y exámenes de control. |
| HU04 | Como postulante, quiero rendir mi simulacro de forma virtual, para no depender del examen en papel. |
| HU05 | Como postulante presencial, quiero registrar mis respuestas desde mi celular, para rendir el examen impreso sin saturar la red de la sede. |
| HU06 | Como postulante, quiero conocer mi nota de forma inmediata al terminar el examen, para no esperar hasta el lunes siguiente. |
| HU07 | Como postulante, quiero ver mi ranking general, para conocer mi posición frente a los demás postulantes. |
| HU08 | Como postulante, quiero ver mi desempeño por curso y mi evolución a lo largo del tiempo, para identificar en qué cursos soy fuerte y en cuáles débil. |
| HU09 | Como postulante, quiero recibir una recomendación personalizada de refuerzo académico, para mejorar en los cursos donde cometo más errores. |
| HU10 | Como docente, quiero consultar las preguntas y temas con mayor tasa de error del grupo, para reforzarlos en clase. |
| HU11 | Como administrador, quiero emitir reportes de inscripción y participación y exportar los resultados, para apoyar las decisiones de la dirección académica. |
| HU12 | Como docente, quiero subir mis separatas en el formato que tenga (Word, PDF o imagen), para que el sistema genere preguntas a partir de ellas sin tener que escribirlas una por una. |
| HU13 | Como docente, quiero revisar, corregir y aprobar las preguntas que propone la inteligencia artificial, para que solo entren al banco de preguntas las que yo valido. |
| HU14 | Como administrador general, quiero registrar docentes con credenciales generadas automáticamente, para que puedan ingresar al sistema a subir separatas y consultar reportes sin necesidad de autoregistro. |
| HU15 | Como administrador, quiero registrar a muchos estudiantes de una sola vez subiendo un archivo Excel con su nombre, DNI, sede y carrera, para no tener que registrarlos de uno en uno. |
| HU16 | Como administrador de sede, quiero ver y gestionar solo a los estudiantes de mi sede, para trabajar únicamente con mi grupo y no modificar los de otras sedes. |
| HU17 | Como administrador, quiero consultar la lista de usuarios del sistema, para saber quién tiene acceso y con qué rol. |
| HU18 | Como administrador, quiero desactivar y reactivar usuarios sin borrarlos, para quitarles el acceso conservando su historial de exámenes y resultados. |
| HU19 | Como administrador general, quiero crear las cuentas de los administradores de cada sede, para delegar en ellos el registro de los estudiantes de su sede. |
| HU20 | Como usuario del sistema, quiero iniciar sesión con mi correo y contraseña, para acceder solo a las funciones que corresponden a mi rol. |
| HU21 | Como usuario del sistema, quiero cambiar mi propia contraseña cuando lo desee, para proteger mi cuenta. |
| HU22 | Como administrador, quiero cambiar mi propio correo, para mantener actualizados mis datos de acceso. |
| HU23 | Como administrador general o de sede, quiero buscar, filtrar y recorrer alfabéticamente el padrón estudiantil desde el servidor, con tamaños de página configurables, para gestionar muchos registros sin cargar datos fuera de mi alcance. |
| HU24 | Como administrador general o de sede, quiero consultar los detalles y acciones permitidas de un estudiante en ventanas accesibles, para gestionarlo sin recorrer formularios largos. |
| HU25 | Como administrador, quiero gestionar las cuentas permitidas desde un padrón compacto y ver su sede y estado reales, para administrar accesos sin confundir el alcance Central con el general. |
| HU26 | Como administrador general, quiero crear y cerrar ciclos y revisar su matrícula histórica consolidada o por sede; como administrador de sede, quiero consultar solo los ciclos y cifras de mi sede. |
| HU27 | Como administrador, quiero que la vinculación válida a un ciclo establezca la matrícula, para evitar contradicciones entre la condición y la inscripción. |
| HU28 | Como administrador general, quiero mantener un catálogo único de los 17 cursos oficiales; como administrador de sede y docente, quiero consultarlo sin modificarlo. |
| HU29 | Como administrador, quiero gestionar docentes con una cuenta, un curso principal y vínculos a sedes autorizadas, para evitar duplicados y limitar el acceso académico por sede. |
| HU33 | Como administrador de sede, quiero crear simulacros integrales con un nombre descriptivo y gestionarlos dentro de mi sede; como administrador general, quiero consultar y supervisar los simulacros de todas las sedes sin modificar sus borradores, para que sean identificables y mantengan su alcance autorizado. |

## Revisión aprobada de alcance académico por sede · planificación 2026-12

Las historias siguientes registran el cambio aprobado por el usuario; no autorizan implementación ni resuelven las decisiones pendientes de la sección 11 de su solicitud.

| ID | Historia | Requisitos previstos |
| --- | --- | --- |
| HU34 | Como administrador de sede, quiero organizar el simulacro de mi sede y seguir las entregas de preguntas por curso y docente, para detectar avances, pendientes e incidencias; el administrador general supervisa todas las sedes. | RF40–RF42 |
| HU35 | Como administrador de sede, quiero programar y publicar los simulacros de mi sede, para que los estudiantes autorizados los rindan dentro de la ventana indicada. | RF43 |
| HU36 | Como administrador autorizado, quiero descargar el cuadernillo de una sede en formato imprimible sin claves, para preparar una aplicación institucional en papel. | RF44 |
| HU37 | Como actor académico autorizado, quiero consultar resultados y análisis del simulacro dentro del alcance de mi sede, curso y examen, para conservar comparaciones válidas. | RF45 |

El docente participa con curso único y vínculo vigente a sede; el tipo de responsabilidad será titular de teoría o seminarios/reforzamiento. Las competencias concretas para entregar preguntas, publicar separatas y validar claves quedan pendientes de decisión.

## Revisión aprobada del flujo académico semanal · 2026-12-06

Esta revisión sustituye historias previas que asignaban al docente preparar preguntas para un simulacro específico. Se conserva la historia previa como evidencia histórica; esta adenda no declara funcionalidades implementadas.

| ID | Historia vigente | Requisitos |
| --- | --- | --- |
| HU38 | Como administrador de sede, quiero planificar temas por curso y semana de un ciclo; como docente, quiero consultarlos sin modificarlos. | RF46; CA-BP15 |

### Revisión aprobada de alcance común · 2026-12-08
HU38 se amplía: el administrador general registra, importa y versiona el temario compartido por ciclo/semana/curso; cada administrador de sede consulta ese temario y define únicamente sus fechas límite; el docente consulta los temas de su curso asignado. Los registros históricos se preservan y una diferencia previa entre sedes impide la consolidación automática hasta revisión académica.
| HU39 | Como docente titular o de reforzamiento, quiero cargar varios materiales académicos asociados a una semana y tema, evitando duplicar la entrega por salón o por día. | RF47, RF49; CA-BP16, BP18 |
| HU40 | Como administrador de sede, quiero seguir los materiales recibidos, faltantes y procesados por docente y semana, sin inferir asistencia ni clases dictadas. | RF48; CA-BP17 |
| HU41 | Como administrador de sede, quiero solicitar un borrador de 100 preguntas seleccionadas del material válido de mi sede y semana, con cantidades por curso y actualidad configurables. | RF50–RF51; CA-BP18–19 |
| HU42 | Como administrador de sede, quiero revisar, corregir, reemplazar y aprobar la versión final antes de publicarla. | RF52–RF53; CA-BP20, CA-RE10 |
| HU43 | Como estudiante que rindió un simulacro, quiero consultar su solucionario congelado después del cierre global de mi sede; como personal administrativo autorizado, quiero consultarlo dentro de mi alcance de rol y sede. | RF54; CA-BP21, CA-RE11, CA-PR10 |
| HU44 | Como administrador general o de sede, quiero importar docentes titulares y de refuerzo mediante una plantilla Excel, revisar los resultados antes de confirmar y seguir el procesamiento, para registrar grupos de docentes sin duplicar cuentas ni alterar credenciales existentes. | RF55; CA-U35 |

### Aclaración aprobada del flujo semanal · 2026-12-06
Las HU41–HU42 representan un simulacro integral por sede/ciclo/semana, programado el sábado, no un simulacro de un curso individual. Tendrá exactamente 100 preguntas de los 17 cursos y actualidad según distribución configurada; cada pregunta conserva cinco alternativas y una clave correcta validada. La aprobación/publicación corresponde al AS y AG solo supervisa. HU39 se complementa: material validado se publica automáticamente como recurso de estudio, AS puede ocultarlo; las entregas tardías se marcan y no entran al borrador semanal automáticamente. El solucionario se habilita después del cierre global y cuando todos los intentos iniciados estén completos; no se define aquí si estudiantes elegibles que nunca iniciaron bloquean el cierre.


| HU45 | Como administrador general o de sede, quiero exportar a Excel los estudiantes o docentes que coinciden con los filtros del padrón, para revisar el conjunto completo dentro de mi ámbito autorizado. | RF56; CA-U36 |
| HU46 | Como administrador de sede, quiero importar un examen integral existente en PDF, revisar y clasificar sus preguntas en una confirmación agrupada, para preparar un simulacro sin depender de materiales semanales ni generar preguntas. AG consulta globalmente en modo de solo lectura. | RF59; CA-BP28 |
| HU47 | Como estudiante participante o personal autorizado, quiero descargar el solucionario A4 del simulacro cerrado, para consultar su snapshot y claves congeladas en un documento legible. | RF60; CA-PR11 |
| HU48 | Como postulante, quiero consultar mi rendimiento y recomendaciones basadas en mis respuestas y temas verificables; para un resultado de demostración, quiero una consulta aislada que no mezcle estadísticas ordinarias. | RF61; CA-AE10 |
| HU49 | Como administrador de sede, quiero editar la configuración o retirar con confirmación un simulacro de borrador de mi sede que aún no tenga intentos, para corregirlo sin poner en riesgo publicaciones ni resultados históricos. | RF62; CA-BP29 |

### Adenda de HU41 · selección inteligente e incorporación explícita · 2026-12-11
HU41 mantiene el simulacro integral RF50. Se agregan tareas de Banco para incorporar al banco candidatas semanales únicamente después de revisión explícita y para permitir una modalidad de selección inteligente por IDs, sin generar preguntas ni publicar automáticamente. La transferencia de contenido confidencial a Gemini queda sujeta a autorización específica conforme a RC17; hasta resolverla, el proveedor real no se utiliza. Matriz aprobada para promoción (2026-12-11): AS revisa, confirma la clave y promueve exclusivamente en su sede; AG consulta y supervisa globalmente sin promover; docente conserva sus operaciones actuales de entrega y consulta de materiales, sin promoción; estudiante no accede a candidatas ni claves.
