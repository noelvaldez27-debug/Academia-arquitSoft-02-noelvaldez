# Restricciones

| ID | Restricción | Descripción |
| --- | --- | --- |
| RC01 | Aplicación web | El sistema debe desarrollarse como una aplicación accesible mediante un navegador web actualizado, desde computadora o celular. |
| RC02 | Control de versiones | El código fuente y los documentos deben gestionarse con Git y mantenerse en un repositorio compartido en GitHub. |
| RC03 | API REST | La comunicación entre el frontend y los servicios del sistema debe realizarse mediante una API REST. |
| RC04 | Contenedores y orquestación | El sistema debe desplegarse en contenedores Docker, con Kubernetes como orquestador objetivo para permitir el escalado automático en producción. En el despliegue académico del Sprint 3 se utiliza una instancia EC2 con docker-compose, por costo. |
| RC05 | Caché en memoria | Las fichas activas y las respuestas temporales durante el examen deben almacenarse en Redis, para no saturar la base de datos. |
| RC06 | Procesamiento asíncrono | El cálculo de puntajes y del ranking debe realizarse en segundo plano mediante colas de mensajes (RabbitMQ). |
| RC07 | Base de datos relacional | La información definitiva debe almacenarse en PostgreSQL. |
| RC08 | Enfoque offline-first | El cliente debe guardar las respuestas localmente y sincronizarlas con el servidor, tolerando conexión a internet intermitente. |
| RC09 | Autenticación propia | El acceso debe realizarse con credenciales generadas por el sistema, sin autoregistro de ningún usuario. Las cuentas de postulantes y docentes usan usuario dni@sofia.edu y contraseña inicial igual al DNI. Las cuentas de administrador, general y de sede, son una excepción: quien las crea define el correo y la contraseña inicial. Los estudiantes los registra un administrador (el de sede, solo en su sede), los docentes los registra el administrador general y las cuentas de administrador de sede las crea el administrador general. |
| RC10 | Examen único por simulacro | Todos los postulantes de un mismo simulacro deben recibir la misma versión y el mismo orden del examen. |
| RC11 | Sin integración con la transmisión de clases | El sistema no se integra con la transmisión de clases virtuales de la academia (fuera de alcance). |
| RC12 | Validación docente de preguntas generadas | Las preguntas propuestas por la inteligencia artificial a partir de las separatas no deben incorporarse al banco de preguntas sin la revisión y aprobación previa del docente. |
| RC13 | Despliegue en AWS | El sistema debe desplegarse en Amazon Web Services, aprovechando los créditos de la cuenta, con las separatas almacenadas en S3 en el despliegue. |
| RC14 | Servicio de IA de capa gratuita | El servicio de inteligencia artificial se consume mediante una capa gratuita con límites de uso, detrás de una interfaz que permita cambiar de proveedor sin modificar los módulos. |
| RC15 | Alcance por sede | Cada estudiante pertenece a una sede. Un administrador de sede solo puede ver, registrar, cargar y desactivar estudiantes de su sede. Solo el administrador general trabaja con todas las sedes, y es único. |
| RC16 | Usuarios sin borrado | Los usuarios no se borran del sistema: se desactivan, para conservar el historial de exámenes y resultados de cada postulante. |
## Revisión de RC09 para postulantes

Las nuevas emisiones de credenciales de postulante usan una contraseña provisional aleatoria y con vigencia. Exigen cambio inicial y mantienen el correo derivado del DNI. La regla original se conserva arriba para trazabilidad; se mantiene la política de docentes y administradores.

### Revisión posterior de credenciales de estudiantes

Para las nuevas cuentas de postulantes, la contraseña inicial aleatoria es válida sin cambio forzado y el cambio desde Mi cuenta es voluntario. La alternativa basada en DNI solo se permite con configuración explícita para `test`/`development`, deshabilitada por defecto y rechazada en otros entornos. Los cambios obligatorios de credenciales provisionales ya emitidas se preservan. El restablecimiento administrativo emite una contraseña criptográficamente aleatoria de 24 horas, exige cambio e invalida sesiones previas. El docente y los administradores no cambian su flujo.

### Aclaración de alcance por sede y persistencia

Las sedes Hana, Urin y Central utilizan la instancia centralizada compartida de PostgreSQL del sistema. El aislamiento es lógico y obligatorio en API/consultas mediante la identidad autenticada: el Administrador general tiene alcance global y cada Administrador de sede tiene exclusivamente su sede. El nombre «Central» no concede privilegios adicionales. Esta aclaración conserva RC07 y RC15; no crea una base por sede.
