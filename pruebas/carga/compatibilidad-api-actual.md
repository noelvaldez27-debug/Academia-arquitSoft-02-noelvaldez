# Compatibilidad k6 con la API actual

## Incompatibilidades identificadas antes de la corrección

- El preparador anterior usa el administrador general para crear y programar simulacros. El contrato actual reserva esas escrituras al administrador de sede autenticado. El general puede crear el ciclo y el temario común.
- La configuración antigua de una pregunta de Álgebra ya no satisface RF50. La publicación exige 95 preguntas académicas y 5 de Actualidad, versiones validadas, temas planificados vigentes, sede, ciclo, semana, orden y programación válidos.
- Las rutas de cantidad y selección parciales por curso no construyen por sí solas un borrador integral. El ámbito académico configura las cuotas oficiales. La selección manual o automática y la revisión deben completarse antes de publicar.
- El preparador exige un simulacro externo preexistente y mezcla credenciales generales con matrículas. Una campaña debe preparar su propio ciclo, administrador de sede, preguntas y postulantes sintéticos en la base aislada.
- Los scripts de campaña admiten otro nombre de proyecto, escriben evidencias fuera de esta carpeta y la opción Desde continúa por todos los escalones. Se requieren ejecuciones individuales de 400, 500 y 600 y un único proyecto aislado.
- El override local de desarrollo cambia el comportamiento de Compose sin archivos explícitos. La carga debe usar siempre -p evalua-campana-k6-demo y los archivos de Compose explícitos, red interna sin puertos publicados, IA simulada y un único planificador.

Los umbrales de criterios-rendimiento.json se conservan. La preparación usa únicamente datos sintéticos del proyecto aislado. No se autoriza ejecutar cargas contra localhost habitual ni AWS.

## Correcciones verificadas

La preparación crea el padrón al publicar como AS y reserva el cierre global al AG.
El primer humo confirmó los tres recorridos k6, pero el cierre del lanzador falló
porque PowerShell convirtió la fecha JSON al formato regional `15/12/2026` y
`Date.parse` en el contenedor devolvió `NaN`. Se transmite ahora un timestamp
numérico. El segundo humo completó también la conciliación con código 0.
