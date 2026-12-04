param(
  [Parameter(Mandatory)][ValidateSet(3,50,100,200,250,300,350,400,450,500,600,650,700,750,800,1000,1300,1500,1600,2000)][int]$Usuarios,
  [switch]$Autorizado,
  [switch]$PerfilEscalable,
  [ValidateSet('evalua-campana-k6-demo','evalua-campana-k6-escalable')][string]$Proyecto='evalua-campana-k6-demo'
)
$ErrorActionPreference='Stop'
if (!$Autorizado) { throw 'Confirma la autorización del escalón con -Autorizado.' }
function Obtener-PoolMaximo([string]$contenedor, [string]$nombre, [int]$predeterminado = 10) {
    $valor = docker exec $contenedor printenv $nombre

    if ($LASTEXITCODE -ne 0 -or "$valor" -notmatch '^\d+$') {
        throw "No se pudo verificar $nombre en $contenedor"
    }

    $valor = "$valor".Trim()
    Write-Host "Pool verificado: $contenedor | $nombre = $valor"
  if ($valor -notmatch '^\d+$' -or [int]$valor -lt 1 -or [int]$valor -gt 50) {
    throw "El pool $nombre del contenedor $contenedor no es válido."
  }
  return [int]$valor
}
if ($env:SEDE_ID -notmatch '^[1-9]\d*$' -or $env:SIMULACRO_ID -notmatch '^[A-Za-z0-9_-]{1,120}$') {
  throw 'Define SEDE_ID y SIMULACRO_ID de un simulacro sintético, publicado y con ventana abierta en el Compose aislado.'
}
$servicioApi=if ($PerfilEscalable) { 'api-perf' } else { 'backend' }
$serviciosWorker=if ($PerfilEscalable) { @('worker-resultados','worker-resultados-perf') } else { @('worker-resultados') }
$backends=@(docker ps --filter "label=com.docker.compose.project=$Proyecto" --filter "label=com.docker.compose.service=$servicioApi" --format '{{.Names}}')
$workers=@()
foreach ($servicio in $serviciosWorker) {
  $workers += @(docker ps --filter "label=com.docker.compose.project=$Proyecto" --filter "label=com.docker.compose.service=$servicio" --format '{{.Names}}')
}
$separatas=@(docker ps --filter "label=com.docker.compose.project=$Proyecto" --filter 'label=com.docker.compose.service=worker-separatas' --format '{{.Names}}')
$programadores=@(if ($PerfilEscalable) {
  @(docker ps --filter "label=com.docker.compose.project=$Proyecto" --filter 'label=com.docker.compose.service=backend' --format '{{.Names}}')
} else { @() })
$b=$backends | Select-Object -First 1
$pgs=@(docker ps --filter "label=com.docker.compose.project=$Proyecto" --filter 'label=com.docker.compose.service=postgres' --format '{{.Names}}')
$mqs=@(docker ps --filter "label=com.docker.compose.project=$Proyecto" --filter 'label=com.docker.compose.service=rabbitmq' --format '{{.Names}}')
$pg=$pgs | Select-Object -First 1
$mq=$mqs | Select-Object -First 1
$wr=$workers | Select-Object -First 1
$env:VUS=[string]$Usuarios
if ($Usuarios -eq 3) {
  $env:MODO_HUMO='si'
  $env:MODO_CAMPANA='no'
} else {
  $env:MODO_HUMO='no'
  $env:MODO_CAMPANA='si'
}
$env:AUTORIZAR_CARGA='si'
$env:API_LOCAL='http://127.0.0.1:3000'
$env:MARCA_SEGUNDOS='1'
$env:USUARIOS_SINTETICOS='/fixture/cuentas.json'
$instrumentacion=$env:EVALUA_PERF_INSTRUMENTACION
if ([string]::IsNullOrWhiteSpace($instrumentacion)) { $instrumentacion='0' }
$destino=$b
if ($PerfilEscalable) { $destino="$Proyecto-balanceador-1" }
if (!$b -or !$wr -or $pgs.Count -ne 1 -or $mqs.Count -ne 1 -or !$separatas.Count -or
    (docker network inspect "${Proyecto}_default" --format '{{.Internal}}') -ne 'true' -or
    (docker port $destino)) {
  throw 'El aislamiento o la configuración simulada no están verificados.'
}
foreach ($nombre in (@($backends) + @($workers) + @($separatas) + @($programadores) + @($destino))) {
  $datosContenedor=docker inspect $nombre | ConvertFrom-Json
  if ($datosContenedor.Config.Labels.'com.docker.compose.project' -ne $Proyecto -or
      !$datosContenedor.State.Running -or (docker port $nombre)) {
    throw 'Se detectó un contenedor fuera del proyecto aislado o con puertos publicados.'
  }
}
if ($backends.Where({ (docker exec $_ printenv ANALITICA_IA) -ne 'simulada' }).Count -or
    (docker exec $separatas[0] printenv SEPARATAS_IA_PROVEEDOR) -ne 'simulado') {
  throw 'El proveedor real de IA no está desactivado.'
}
if ($PerfilEscalable) {
  $trabajosApi = docker exec $backends[0] printenv EVALUA_TRABAJOS_PROGRAMADOS
  $entornoBase = (docker inspect $programadores[0] | ConvertFrom-Json).Config.Env
  $baseDeshabilitaTrabajos = @($entornoBase | Where-Object { $_ -eq 'EVALUA_TRABAJOS_PROGRAMADOS=0' }).Count -gt 0
  if ($backends.Count -lt 2 -or $workers.Count -lt 1 -or $programadores.Count -ne 1 -or
      $trabajosApi -ne '0' -or $baseDeshabilitaTrabajos -or
      (docker inspect $destino | ConvertFrom-Json).Config.Labels.'com.docker.compose.project' -ne $Proyecto) {
    throw 'Perfil escalable inválido: API replicada, workers, balanceador y un único scheduler activo requeridos.'
  }
  $poolApiConfigurado = [int]$env:PERF_DB_POOL_MAX_API
  $poolWorkerConfigurado = [int]$env:PERF_DB_POOL_MAX_WORKER
  if ($poolApiConfigurado -lt 1 -or $poolWorkerConfigurado -lt 1) {
    throw 'No se definieron los pools configurados para las instancias escalables.'
  }
  $apiPerf = @(docker ps --filter "label=com.docker.compose.project=$Proyecto" --filter 'label=com.docker.compose.service=api-perf' --format '{{.Names}}')
  $workersPerf = @(docker ps --filter "label=com.docker.compose.project=$Proyecto" --filter 'label=com.docker.compose.service=worker-resultados-perf' --format '{{.Names}}')
  $totalPoolApi = 0
  foreach ($nombre in $apiPerf) {
    $poolReal = Obtener-PoolMaximo $nombre 'DB_POOL_MAX_API'
    if ($poolReal -ne $poolApiConfigurado -or
        (docker exec $nombre printenv UV_THREADPOOL_SIZE) -ne $env:PERF_UV_THREADPOOL_SIZE -or
        (docker exec $nombre printenv EVALUA_TRABAJOS_PROGRAMADOS) -ne '0') {
      throw 'Una instancia API no coincide con los pools, hilos o ejecución de tareas configurados.'
    }
    $totalPoolApi += $poolReal
  }
  $totalPoolResultados = 0
  foreach ($nombre in $workers) {
    $poolReal = Obtener-PoolMaximo $nombre 'DB_POOL_MAX_WORKER'
    if ($poolReal -ne $poolWorkerConfigurado) { throw 'Los pools de Resultados no coinciden con la configuración.' }
    $totalPoolResultados += $poolReal
  }
  $poolScheduler = Obtener-PoolMaximo $programadores[0] 'DB_POOL_MAX_API'
  $poolSeparatas = Obtener-PoolMaximo $separatas[0] 'DB_POOL_MAX_WORKER'
  if ($poolScheduler -ne [int]$env:PERF_DB_POOL_MAX_SCHEDULER -or
      $poolSeparatas -ne [int]$env:PERF_DB_POOL_MAX_SEPARATAS) {
    throw 'El scheduler o el worker de separatas no coincide con los pools declarados.'
  }
  $salidaMaxPostgres = 'SHOW max_connections;' | docker exec -i $pg sh -c 'psql -X -A -t -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
  if ($LASTEXITCODE -ne 0 -or $salidaMaxPostgres -notmatch '^\d+$') {
    throw 'No se pudo verificar max_connections en PostgreSQL.'
  }
  $totalConexiones = $totalPoolApi + $totalPoolResultados + $poolScheduler + $poolSeparatas
  if ($totalConexiones -gt ([int]$salidaMaxPostgres - 20)) {
    throw "El presupuesto de pools ($totalConexiones) supera el límite seguro de PostgreSQL."
  }
}
if ($env:ADMIN_SINTETICO_CORREO -notlike '*.invalid' -or !$env:ADMIN_SINTETICO_PASSWORD) {
  throw 'Proporciona las credenciales sintéticas de la ejecución mediante el entorno del proceso.'
}
$contenedoresProyecto=@(docker ps -aq --filter "label=com.docker.compose.project=$Proyecto")
if (!$contenedoresProyecto.Count) { throw 'No hay contenedores del proyecto aislado verificado.' }
foreach ($idContenedor in $contenedoresProyecto) {
  if (docker port $idContenedor) { throw 'El proyecto aislado no debe publicar puertos en el host.' }
}
$fixture=Get-Content -Raw -Encoding UTF8 pruebas/carga/preparar-humo.cjs | docker exec -i -e VUS -e MODO_CAMPANA -e CICLO_EXISTENTE_ID -e SEDE_ID -e SIMULACRO_ID -e ADMIN_SINTETICO_CORREO -e ADMIN_SINTETICO_PASSWORD $b node -
if ($LASTEXITCODE -ne 0 -or !$fixture) { throw 'No se preparó el conjunto sintético.' }
$datos=$fixture | ConvertFrom-Json
$env:CICLO_ID=$datos.cicloId
$env:SIMULACRO_ID=$datos.simulacroId
$sub="docs/evidencias/campana-k6/vu-$Usuarios-"+(Get-Date -Format 'yyyyMMdd-HHmmss')
$idTemporal=[Guid]::NewGuid().ToString('N')
$e=(New-Item -ItemType Directory (Join-Path ([IO.Path]::GetTempPath()) "evalua-evidencia-$idTemporal")).FullName
$f=(New-Item -ItemType Directory (Join-Path ([IO.Path]::GetTempPath()) "evalua-fixture-$idTemporal")).FullName
$g=(Resolve-Path 'pruebas/carga').Path
$criterios=Get-Content -Raw -Encoding UTF8 (Join-Path $g 'criterios-rendimiento.json') | ConvertFrom-Json
$env:RENDIMIENTO_CRITERIOS_VERSION=$criterios.version
$trabajo=$null
try {
  ConvertTo-Json -InputObject @($datos.cuentas) -Compress | Set-Content -Encoding ascii (Join-Path $f 'cuentas.json')
  docker info --format 'cpu={{.NCPU}} mem_bytes={{.MemTotal}} docker={{.ServerVersion}}' | Set-Content (Join-Path $e 'entorno.txt')
  git rev-parse HEAD | Add-Content (Join-Path $e 'entorno.txt')
  docker image inspect grafana/k6:1.0.0 --format '{{index .RepoDigests 0}}' | Add-Content (Join-Path $e 'entorno.txt')
  "VUS=$Usuarios MARCA_SEGUNDOS=$env:MARCA_SEGUNDOS red_interna=true PERF_INSTRUMENTACION=$instrumentacion UV_THREADPOOL_SIZE=$(docker exec $b printenv UV_THREADPOOL_SIZE)" | Add-Content (Join-Path $e 'entorno.txt')
  "RENDIMIENTO_CRITERIOS_VERSION=$env:RENDIMIENTO_CRITERIOS_VERSION" | Add-Content (Join-Path $e 'entorno.txt')
  $pool=docker exec $b printenv DB_POOL_MAX_API
  "DB_POOL_MAX_API=$pool" | Add-Content (Join-Path $e 'entorno.txt')
  "API_INSTANCIAS=$($backends.Count) WORKER_RESULTADOS=$($workers.Count) SCHEDULERS=$($programadores.Count) PERFIL_ESCALABLE=$PerfilEscalable" | Add-Content (Join-Path $e 'entorno.txt')
  foreach ($nombre in $workers) { "DB_POOL_MAX_WORKER=$nombre|$(docker exec $nombre printenv DB_POOL_MAX_WORKER)" | Add-Content (Join-Path $e 'entorno.txt') }
  $trabajo=Start-Job -ArgumentList $e,$Proyecto -ScriptBlock {
    param($destino,$proyectoObservado)
    $ruta=Join-Path $destino 'recursos.txt'
    while ($true) {
      $instante=(Get-Date).ToUniversalTime().ToString('o')
      docker stats --no-stream --format '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.PIDs}}|{{.NetIO}}|{{.BlockIO}}' |
        Where-Object { $_ -like "$proyectoObservado-*" } | ForEach-Object { "$instante|$_" } | Add-Content $ruta
      Start-Sleep -Seconds 1
    }
  }
  $PSNativeCommandUseErrorActionPreference=$false
  $inicioMetricas=(Get-Date).ToUniversalTime().ToString('o')
  docker run --rm --name "$Proyecto-generador" --network "container:$destino" --user 0 --mount "type=bind,source=$g,target=/guion,readonly" --mount "type=bind,source=$f,target=/fixture,readonly" --mount "type=bind,source=$e,target=/evidencia" -e VUS -e MARCA_SEGUNDOS -e MODO_HUMO -e API_LOCAL -e AUTORIZAR_CARGA -e USUARIOS_SINTETICOS -e ADMIN_SINTETICO_CORREO -e ADMIN_SINTETICO_PASSWORD -e CICLO_ID -e SIMULACRO_ID -e RENDIMIENTO_CRITERIOS_VERSION grafana/k6:1.0.0 run --out json=/evidencia/metricas.ndjson /guion/simulacro.k6.js
  $codigo=$LASTEXITCODE
  "k6_exit=$codigo" | Set-Content (Join-Path $e 'salida.txt')
  docker ps --filter "label=com.docker.compose.project=$Proyecto" --format '{{.Names}}|{{.Status}}|{{.Ports}}' | Set-Content (Join-Path $e 'servicios.txt')
  docker exec $mq rabbitmqctl list_queues name messages_ready messages_unacknowledged | Set-Content (Join-Path $e 'colas.txt')
  foreach ($nombre in $backends) { docker logs --since $inicioMetricas $nombre 2>&1 | Where-Object { $_ -match 'PERFIL_K6 ' } | Add-Content (Join-Path $e 'perfil-backend.txt') }
  foreach ($nombre in $workers) { docker logs --since $inicioMetricas $nombre 2>&1 | Where-Object { $_ -match 'EVALUA_PERF_RESULTADOS|PERFIL_K6 ' } | Add-Content (Join-Path $e 'perfil-worker-resultados.txt') }
  $id=[Guid]::Parse($datos.simulacroId).ToString()
  $sql=@"
SELECT
 (SELECT count(*) FROM habilitados_simulacro_rendicion WHERE simulacro_id='$id') inscritos,
 (SELECT count(*) FROM examenes_rendicion WHERE simulacro_id='$id') intentos,
 (SELECT count(*) FROM examenes_rendicion WHERE simulacro_id='$id' AND cierre IS NOT NULL) finalizados,
 (SELECT count(*) FROM resultados_examen WHERE simulacro_id='$id') calificados,
 (SELECT count(DISTINCT postulante_id) FROM examenes_rendicion WHERE simulacro_id='$id') postulantes_distintos,
 (SELECT count(*) FROM resultados_examen WHERE simulacro_id='$id' AND puntaje_centesimos=100000) notas_esperadas,
 (SELECT count(*)-count(DISTINCT postulante_id) FROM examenes_rendicion WHERE simulacro_id='$id') intentos_duplicados,
 (SELECT count(*)-count(DISTINCT examen_id) FROM resultados_examen WHERE simulacro_id='$id') resultados_duplicados;
"@
  $sql | docker exec -i $pg sh -c 'psql -X -A -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' | Set-Content (Join-Path $e 'postgres.txt')
  @'
const { crearClienteRedis, obtenerConfiguracionRedisDesdeEnv } = require('/app/dist/compartido/infraestructura');
(async () => {
  const cliente = crearClienteRedis(obtenerConfiguracionRedisDesdeEnv());
  try {
    console.log(await cliente.ping());
    for (const linea of (await cliente.info('memory')).split(/\r?\n/)) {
      if (/^(used_memory|used_memory_peak):/.test(linea)) console.log(linea);
    }
  } finally { await cliente.quit(); }
})().catch(error => { console.error(error.name); process.exitCode = 1; });
'@ | docker exec -i $b node - | Set-Content (Join-Path $e 'redis.txt')
  Stop-Job $trabajo
  Remove-Job $trabajo
  $trabajo=$null
  if (!(Test-Path -LiteralPath (Join-Path $e 'resumen.json') -PathType Leaf) -or
      !(Test-Path -LiteralPath (Join-Path $e 'metricas.ndjson') -PathType Leaf)) {
    throw 'k6 no generó las evidencias requeridas.'
  }
  node (Join-Path $g 'verificar-evidencia.mjs') $e
  if ($LASTEXITCODE) { throw 'La evidencia no superó la verificación.' }
  Move-Item -LiteralPath $e -Destination $sub
  node (Join-Path $g 'generar-dashboard.mjs') $sub --salida (Join-Path $sub 'dashboard.html')
  if ($LASTEXITCODE) { throw 'No se pudo generar el dashboard de las métricas observadas.' }
  node (Join-Path $g 'verificar-evidencia.mjs') $sub
  if ($LASTEXITCODE) { throw 'El dashboard o la evidencia no superaron la verificación de seguridad.' }
  "evidencia=$sub codigo=$codigo"
  exit $codigo
} finally {
  if ($trabajo) { Stop-Job $trabajo; Remove-Job $trabajo }
  Remove-Item -LiteralPath (Join-Path $f 'cuentas.json') -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $f -ErrorAction SilentlyContinue
  if (Test-Path -LiteralPath $e) {
    Get-ChildItem -LiteralPath $e -File | Remove-Item
    Remove-Item -LiteralPath $e
  }
}
