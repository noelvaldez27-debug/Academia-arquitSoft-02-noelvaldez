# Sistema de diseño EVALUA-NET

Guía progresiva para cambios de frontend. Reutiliza React, TypeScript, Tailwind y los componentes existentes; no implica rediseñar todas las pantallas.

## Identidad y tokens vigentes

Usar la identidad textual EVALUA-NET / Academia Preuniversitaria Sofía. En `frontend/src/estilos.css` los tokens globales son marino `#132238`, acción `#2563EB`, acción oscura `#1E3A8A`, fondo `#F1F5F9`, azul suave `#EFF6FF`, tinta `#0F172A`, texto secundario `#64748B`, bordes `#E2E8F0`, éxito `#059669`, aviso `#D97706`, error `#DC2626` y violeta `#7C3AED`. Tipografía `Inter Variable` con sans-serif de sistema como respaldo. El azul institucional permanece como navegación y acción primaria.

## Paleta y acentos por módulo

El componente `EncabezadoModulo` y los iconos del menú aplican acentos discretos; el acento no reemplaza el color institucional ni tiñe toda la página.

| Módulo | Acento | Fondo suave |
|---|---|---|
| Gestión de usuarios | `#2563EB` | `#EFF6FF` |
| Banco de preguntas | `#7C3AED` | `#F5F3FF` |
| Rendición de examen | `#0891B2` | `#ECFEFF` |
| Resultados | `#059669` | `#ECFDF5` |
| Ranking y reportes | `#D97706` | `#FFFBEB` |
| Analítica | `#4F46E5` | `#EEF2FF` |

Los estados conservan texto visible además del color: éxito en verde, pendiente en ámbar, programado en azul, procesamiento en violeta, error/rechazo en rojo e inactivo/archivado/cerrado en gris. Las combinaciones de fondo suave utilizan texto oscuro para mantener legibilidad.

## Tipografía, espacio y superficies

- Mantener jerarquía semántica: un título principal por vista, encabezados de sección claros, texto de ayuda cercano al control y errores ligados al campo.
- Seguir escala de espaciado Tailwind en múltiplos regulares de 4 px; formularios con separación uniforme y alineación de etiquetas/acciones.
- Priorizar superficies planas y divisores discretos. Usar radios existentes con moderación; evitar pilas de tarjetas, sombras decorativas y contenido duplicado.
- Tablas compactas con encabezado visible, columnas ajustadas, filas legibles y desplazamiento interno en pantallas estrechas. Mantener paginación visible fuera del scroll y 15 elementos por defecto donde aplica al padrón.

## Componentes y estados

- Reutilizar `Boton`, `Campo`, `Selector`, `Estado` y `Ventana` en `frontend/src/compartido/controles.tsx`. No crear controles de aspecto duplicado si el compartido cubre el uso.
- Acciones primarias claras; secundarias con estilo neutral; destructivas requieren confirmación. Áreas clicables y campos mantienen altura táctil existente (`min-h-11`).
- Formularios agrupados por tarea, con valores persistentes ante errores seguros y mensajes de éxito/error informativos.
- Modales con título accesible, cierre explícito, teclado, foco visible y restaurado, contenido desplazable en móvil y acciones distinguibles.
- Todo flujo contempla carga, vacío, error y éxito. Procesos asíncronos anuncian estado textual; barras de progreso solo si el backend ofrece una proporción real.
- Gráficos con título, unidades y resumen/tabla equivalente; el color no será la única codificación.

## Navegación y responsive

- Mostrar solo destinos autorizados por rol; el backend conserva la autoridad de permisos.
- Agrupar el menú lateral por los módulos funcionales autorizados para el perfil y mostrar las secciones como pestañas internas. Mantener «Mi cuenta» separada y no ofrecer una pantalla Inicio que replique destinos.
- Mantener rutas anteriores mediante redirecciones a la sección equivalente cuando el rol tenga permiso; una ruta antigua nunca concede acceso adicional.
- En móvil permitir el desplazamiento horizontal de pestañas, con foco visible y nombres accesibles; en escritorio mantener el menú lateral compacto.
- Mantener navegación marino con estado actual identificable por texto/forma además del color.
- Diseñar primero para móvil: controles refluibles, formularios en una columna, tablas con scroll controlado y modales que caben en viewport. En escritorio puede ampliarse el ancho sin aumentar el ruido visual.
- Respetar `prefers-reduced-motion`; no añadir animación salvo que comunique estado sin retrasar interacción.

## Accesibilidad y revisión

WCAG 2.2 AA es objetivo de diseño, no certificación. Verificar contraste medido para cada combinación, teclado, foco, nombre/estado accesible, etiquetas, errores, zoom/reflujo y alternativa textual a gráficos. Las pruebas automatizadas complementan, no reemplazan, AC06.

Para cada pantalla cambiada: ejecutar pruebas focalizadas; si el entorno lo permite, guardar y revisar capturas Playwright en escritorio y móvil. Capturas sintéticas no sustituyen revisión manual del producto. Evitar iconos decorativos, gradientes innecesarios, bordes muy redondeados, espacios vacíos injustificados y textos redundantes.

## Aplicación administrativa compacta

- Usar `.barra-acciones` para el título y las acciones principales; mantener una sola identificación de usuario en el encabezado y omitir el rol repetido.
- En listados, usar `.filtros-admin`, `.tabla-admin` y `EtiquetaEstado`. Mantener la cabecera visible dentro del contenedor desplazable; la paginación permanece fuera del desplazamiento de filas.
- En Gestión de usuarios, las acciones de importación e historial viven en la pestaña interna de cargas, sin duplicarlas en el padrón. Filtros conservan búsqueda y paginación del servidor.
- Sedes se muestran en tarjetas con únicamente el nombre conocido por el catálogo actual; no hay indicadores de cantidad ni administrador asignado disponibles en esta API, por lo que no se presentan datos inventados.
- Ciclos usan tabla con fecha `DD/MM/AAAA`, detalles y cierre según permisos existentes. Alta de ciclo y sede usa `Ventana`, con Cancelar y errores dentro del diálogo; el cierre ocurre solo después de una respuesta exitosa.
- Los cuadros de estado mantienen texto visible además del color. No convertir marcadores visuales en métricas ni cambiar estados o permisos para adaptar la presentación.
- El menú mantiene el fondo marino, distingue cada icono por módulo y usa azul institucional para el destino seleccionado. Las pestañas usan una superficie azul suave y conservan nombres, rutas y permisos.
- `Boton` permite iconos decorativos accesibles como `aria-hidden`; los botones primarios, secundarios, destructivos y de confirmación conservan textos explícitos y estilos compartidos. `Campo` añade icono solo a entradas de búsqueda.
- `EncabezadoModulo` presenta título, descripción e icono en una superficie compacta. No agrega peticiones ni KPI. Las tarjetas de indicadores se añaden solo cuando un contrato existente entrega la métrica autorizada sin cálculos incompletos por paginación.
- Tablas usan encabezados azules suaves y filas alternadas discretas, manteniendo los contenedores de scroll existentes para evitar barras duplicadas.

### Aplicación al flujo académico semanal (pendiente de interfaz)

Reutilizar el diseño vigente dentro de Banco: planificación/materiales/seguimiento/generación/revisión con nombres claros por rol. AS distingue titulares/refuerzo y estados observados; docente consulta tema y carga materiales sin controles de edición de planificación; estudiante distingue material publicado, próximo simulacro y solucionario disponible. El color acompaña texto o ícono, nunca es el único indicador. No crear KPI sin agregados de API. Mantener teclado, foco, diálogos y reflujo móvil; la guía no habilita el flujo experimental de carga administrativa PDF.

### Etapa 2 · pantalla de planificación semanal
La pestaña permanece dentro de Banco. Administración dispone de filtros de ciclo/sede/semana/curso/búsqueda; docente consulta en modo lectura con curso, tipo y sedes desde APIs autorizadas. Formularios e historial versionado reutilizan componentes compartidos. La tabla informa semana, curso, tema, estado real y fecha individual. La carga matricial XLSX ofrece área delimitada, botón visible, nombre/tamaño y acciones de quitar/reemplazar; la vista previa muestra sede/ciclo, semanas, celda de origen y estados, con filtros y paginación. La confirmación requiere cero errores. Playwright/revisión humana siguen pendientes.

Actualización de roles: la cabecera/contexto presenta nombres de sede, nunca IDs técnicos. AG usa filtro de sede opcional y vista de solo lectura; AS no obtiene selector editable de sede; docente ve su asignación vigente y solo consulta. En el padrón, cada formulario se monta únicamente en su ventana activa y los borradores se limpian al cerrar/cambiar pestaña, evitando ventanas superpuestas e IDs duplicados. Los selectores para filtrar curso y asignar curso a un tema tienen etiquetas distintas. La validación responsive/teclado en navegador continúa pendiente de Playwright y revisión humana.
