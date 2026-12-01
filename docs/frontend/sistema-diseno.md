# Sistema de diseño EVALUA-NET

Guía progresiva para cambios de frontend. Reutiliza React, TypeScript, Tailwind y los componentes existentes; no implica rediseñar todas las pantallas.

## Identidad y tokens vigentes

Usar la identidad textual EVALUA-NET / Academia Preuniversitaria Sofía. En `frontend/src/estilos.css` ya están definidos los tokens: marino `#14243a`, acción `#1d4ed8`, fondo `#f8fafc`, tinta `#0f172a`, correcto `#166534`, aviso `#92400e`, error `#b91c1c`. Tipografía `Inter Variable` con sans-serif de sistema como respaldo. No agregar tonos alternativos sin justificar legibilidad, contraste y uso.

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
- Mantener navegación marino con estado actual identificable por texto/forma además del color.
- Diseñar primero para móvil: controles refluibles, formularios en una columna, tablas con scroll controlado y modales que caben en viewport. En escritorio puede ampliarse el ancho sin aumentar el ruido visual.
- Respetar `prefers-reduced-motion`; no añadir animación salvo que comunique estado sin retrasar interacción.

## Accesibilidad y revisión

WCAG 2.2 AA es objetivo de diseño, no certificación. Verificar contraste medido para cada combinación, teclado, foco, nombre/estado accesible, etiquetas, errores, zoom/reflujo y alternativa textual a gráficos. Las pruebas automatizadas complementan, no reemplazan, AC06.

Para cada pantalla cambiada: ejecutar pruebas focalizadas; si el entorno lo permite, guardar y revisar capturas Playwright en escritorio y móvil. Capturas sintéticas no sustituyen revisión manual del producto. Evitar iconos decorativos, gradientes innecesarios, bordes muy redondeados, espacios vacíos injustificados y textos redundantes.