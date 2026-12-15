param(
  [Parameter(Mandatory)][ValidateSet(400,500,600,800,900,1000,1250,1500,3)][int]$Usuarios,
  [switch]$Autorizado
)
$ErrorActionPreference = 'Stop'
if (!$Autorizado) { throw 'Confirma la ejecución individual con -Autorizado.' }
$proyecto = 'evalua-campana-k6-demo'
$guion = $PSScriptRoot
. (Join-Path $guion 'resultado-k6.ps1')
if ($env:DOCKER_HOST -and $env:DOCKER_HOST -notmatch '^(npipe|unix)://') {
  throw 'Solo se admite Docker local.'
}
$endpoint = docker context inspect --format '{{.Endpoints.docker.Host}}'
if ($LASTEXITCODE -ne 0 -or $endpoint -notmatch '^(npipe|unix)://') {
  throw 'El contexto Docker debe ser local.'
}
function Obtener-ServicioAislado([string]$servicio, [int]$cantidad) {
  $nombres = @(docker ps --filter "label=com.docker.compose.project=$proyecto" --filter "label=com.docker.compose.service=$servicio" --format '{{.Names}}')
  if ($LASTEXITCODE -ne 0 -or $nombres.Count -ne $cantidad) { throw "Se requieren $cantidad instancias de $servicio." }
  return $nombres
}
function Leer-Variable([string]$contenedor, [string]$nombre) {
  $valor = docker exec $contenedor printenv $nombre 2>$null
  if ($LASTEXITCODE -ne 0) { return '' }
  return "$valor".Trim()
}
$red = "${proyecto}_default"
if ((docker network inspect $red --format '{{.Internal}}') -ne 'true') { throw 'La red debe ser interna.' }
$todos = @(docker ps -q --filter "label=com.docker.compose.project=$proyecto")
if (!$todos.Count) { throw 'El proyecto aislado no está iniciado.' }
foreach ($id in $todos) {
  if (docker port $id) { throw 'El proyecto aislado no debe publicar puertos en el host.' }
  $redes = docker inspect --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' $id
  if ($LASTEXITCODE -ne 0 -or $redes.Trim() -ne $red) { throw 'Un contenedor está conectado a otra red.' }
}
$apis = @(Obtener-ServicioAislado 'api-perf' 2)
$workers = @(Obtener-ServicioAislado 'worker-resultados' 1) + @(Obtener-ServicioAislado 'worker-resultados-perf' 1)
$base = @(Obtener-ServicioAislado 'backend' 1)[0]
$pg = @(Obtener-ServicioAislado 'postgres' 1)[0]
$balanceador = @(Obtener-ServicioAislado 'balanceador' 1)[0]
$separatas = @(Obtener-ServicioAislado 'worker-separatas' 1)[0]
$null = @(Obtener-ServicioAislado 'rabbitmq' 1)
if ((Leer-Variable $base 'ADMIN_GENERAL_CORREO') -notlike '*.invalid' -or
    (Leer-Variable $base 'DB_HOST') -ne 'postgres' -or
    (Leer-Variable $base 'RABBITMQ_HOST') -ne 'rabbitmq' -or
    (Leer-Variable $base 'REDIS_HOST') -ne 'redis' -or
    (Leer-Variable $base 'ANALITICA_IA') -ne 'simulada' -or
    (Leer-Variable $separatas 'SEPARATAS_IA_PROVEEDOR') -ne 'simulado') {
  throw 'Se exige administrador sintético y proveedores simulados.'
}
foreach ($c in $apis) {
  if ((Leer-Variable $c 'DB_POOL_MAX_API') -ne '4' -or
      (Leer-Variable $c 'DB_POOL_MAX_WORKER') -ne '4' -or
      (Leer-Variable $c 'UV_THREADPOOL_SIZE') -ne '4' -or
      (Leer-Variable $c 'EVALUA_TRABAJOS_PROGRAMADOS') -ne '0') {
    throw 'Las dos API deben usar pools 4, hilos 4 y tareas programadas deshabilitadas.'
  }
  if ($env:EVALUA_PERF_INSTRUMENTACION -eq '1' -and
      (Leer-Variable $c 'EVALUA_PERF_INSTRUMENTACION') -ne '1') {
    throw 'La campaña solicitó instrumentación pero una API no la tiene habilitada.'
  }
}
foreach ($c in $workers) {
  $hilos = Leer-Variable $c 'UV_THREADPOOL_SIZE'
  if ((Leer-Variable $c 'DB_POOL_MAX_WORKER') -ne '4' -or ($hilos -and $hilos -ne '4')) {
    throw 'Los dos workers deben usar pool 4 e hilos 4 (valor predeterminado de Node).'
  }
}
docker image inspect grafana/k6:1.0.0 --format '{{.Id}}' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Falta la imagen local grafana/k6:1.0.0.' }

$marca = [Guid]::NewGuid().ToString('N')
$runtime = Join-Path $guion ('.runtime/' + $marca)
$evidencia = Join-Path $guion ('evidencias/vu-' + $Usuarios + '-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
$variables = @('VUS','EVALUA_PROYECTO_K6','AUTORIZAR_CARGA','API_LOCAL','MARCA_SEGUNDOS',
  'USUARIOS_SINTETICOS','SIMULACRO_ID','CICLO_ID','ADMIN_SINTETICO_CORREO',
  'ADMIN_SINTETICO_PASSWORD','RENDIMIENTO_CRITERIOS_VERSION','FIN_PROGRAMADO','ACCION_K6')
$anteriores = @{}
foreach ($v in $variables) { $anteriores[$v] = [Environment]::GetEnvironmentVariable($v, 'Process') }
$encodingAnterior = $OutputEncoding
$muestreo = $null
$muestreoPg = $null
try {
  $OutputEncoding = New-Object Text.UTF8Encoding($false)
  $env:VUS = [string]$Usuarios
  $env:EVALUA_PROYECTO_K6 = $proyecto
  $salida = Get-Content -Raw -Encoding UTF8 (Join-Path $guion 'preparar-integral.cjs') |
    docker exec -i -e EVALUA_PROYECTO_K6 -e VUS $base node -
  if ($LASTEXITCODE -ne 0 -or !$salida) { throw 'Falló la preparación sintética; se conserva lo creado en el proyecto aislado.' }
  $datos = $salida | ConvertFrom-Json
  $salida = $null
  if ($datos.cuentas.Count -ne $Usuarios -or !$datos.simulacroId) { throw 'Preparación incompleta.' }
  $null = New-Item -ItemType Directory -Path $runtime -Force
  $null = New-Item -ItemType Directory -Path $evidencia
  ConvertTo-Json -InputObject @($datos.cuentas) -Compress -Depth 4 |
    Set-Content -Encoding ascii -LiteralPath (Join-Path $runtime 'cuentas.json')
  $env:SIMULACRO_ID = $datos.simulacroId
  $env:CICLO_ID = $datos.cicloId
  $env:FIN_PROGRAMADO = [string]$datos.finEpoch
  $env:ADMIN_SINTETICO_CORREO = $datos.adminCorreo
  $env:ADMIN_SINTETICO_PASSWORD = $datos.adminPassword
  $env:AUTORIZAR_CARGA = 'si'
  $env:API_LOCAL = 'http://127.0.0.1:3000'
  $env:MARCA_SEGUNDOS = '1'
  $env:USUARIOS_SINTETICOS = '/fixture/cuentas.json'
  $env:RENDIMIENTO_CRITERIOS_VERSION = (Get-Content -Raw (Join-Path $guion 'criterios-rendimiento.json') | ConvertFrom-Json).version
  @(
    "RENDIMIENTO_CRITERIOS_VERSION=$env:RENDIMIENTO_CRITERIOS_VERSION"
    'PROYECTO=evalua-campana-k6-demo'
    'API=2 WORKERS_RESULTADOS=2 POOL_API=4 POOL_WORKER=4 HILOS=4'
    "SIMULACRO_ID=$($datos.simulacroId)"
    "VUS=$Usuarios"
  ) | Set-Content -Encoding ascii (Join-Path $evidencia 'entorno.txt')
  $inicioMetricas = (Get-Date).ToUniversalTime().ToString('o')
  $muestreo = Start-Job -ArgumentList (,$todos) -ScriptBlock {
    param($contenedores)
    while ($true) {
      $instante = (Get-Date).ToUniversalTime().ToString('o')
      docker stats --no-stream --format '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}' @contenedores |
        ForEach-Object { "$instante|$_" }
      Start-Sleep -Seconds 2
    }
  }
  if ($env:EVALUA_PERF_INSTRUMENTACION -eq '1') {
    $sqlBloqueos = Get-Content -Raw -Encoding UTF8 (Join-Path $guion 'observar-bloqueos.sql')
    $muestreoPg = Start-Job -ArgumentList $pg,$sqlBloqueos -ScriptBlock {
      param($contenedor, $consulta)
      while ($true) {
        $consulta | docker exec -i $contenedor sh -c 'psql -X -A -t -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
        if ($LASTEXITCODE -ne 0) { throw 'Falló el muestreo PostgreSQL.' }
        Start-Sleep -Seconds 1
      }
    }
  }
  $psNative = $PSNativeCommandUseErrorActionPreference
  $PSNativeCommandUseErrorActionPreference = $false
  docker run --rm --pull=never --label "com.docker.compose.project=$proyecto" --name "$proyecto-k6-$marca" --network "container:$balanceador" --user 0 --mount "type=bind,source=$guion,target=/guion,readonly" --mount "type=bind,source=$runtime,target=/fixture,readonly" --mount "type=bind,source=$evidencia,target=/evidencia" -e VUS -e AUTORIZAR_CARGA -e API_LOCAL -e MARCA_SEGUNDOS -e USUARIOS_SINTETICOS -e ADMIN_SINTETICO_CORREO -e ADMIN_SINTETICO_PASSWORD -e CICLO_ID -e SIMULACRO_ID -e RENDIMIENTO_CRITERIOS_VERSION grafana/k6:1.0.0 run --out json=/evidencia/metricas.ndjson /guion/simulacro.k6.js
  $codigo = $LASTEXITCODE
  $finMetricas = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
  Stop-Job $muestreo
  Receive-Job $muestreo | Set-Content (Join-Path $evidencia 'recursos.txt')
  Remove-Job $muestreo
  $muestreo = $null
  $PSNativeCommandUseErrorActionPreference = $psNative
  if ($muestreoPg) {
    Stop-Job $muestreoPg
    Receive-Job $muestreoPg | Set-Content -Encoding utf8 (Join-Path $evidencia 'bloqueos-postgres.txt')
    Remove-Job $muestreoPg
    $muestreoPg = $null
    $desde = ([datetime]::Parse($inicioMetricas)).ToUniversalTime().AddSeconds(-1).ToString('yyyy-MM-ddTHH:mm:ssZ')
    for ($i = 0; $i -lt $apis.Count; $i++) {
      docker logs --since $desde --until $finMetricas $apis[$i] 2>&1 |
        Where-Object { "$_" -match '^PERFIL_K6 ' } |
        ForEach-Object { "$_".Substring(10) } |
        Set-Content -Encoding utf8 (Join-Path $evidencia ("perfil-api-" + ($i + 1) + '.ndjson'))
    }
  }
  "k6_exit=$codigo" | Set-Content -Encoding ascii (Join-Path $evidencia 'salida.txt')
  docker stats --no-stream --format '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}' |
    Where-Object { $_ -like "$proyecto-*" } | Set-Content (Join-Path $evidencia 'recursos-finales.txt')
  # 99 indica umbrales incumplidos. La conciliación sigue siendo obligatoria.
  if (!(Test-ConciliableK6 $codigo)) { throw "k6 terminó con código $codigo. Evidencia conservada en $evidencia" }
  $env:ACCION_K6 = 'cerrar'
  $cierre = Get-Content -Raw -Encoding UTF8 (Join-Path $guion 'preparar-integral.cjs') |
    docker exec -i -e EVALUA_PROYECTO_K6 -e VUS -e ACCION_K6 -e SIMULACRO_ID -e FIN_PROGRAMADO $base node -
  $codigoCierre = $LASTEXITCODE
  $conciliacion = if ($codigoCierre -eq 0 -and $cierre) { $cierre | ConvertFrom-Json } else {
    [pscustomobject]@{ valida = $false; estado = 'NO_VERIFICADO'; codigo = $codigoCierre }
  }
  $conciliacion | ConvertTo-Json -Depth 5 | Set-Content -Encoding UTF8 (Join-Path $evidencia 'conciliacion.json')
  $idSimulacro = [Guid]::Parse($datos.simulacroId).ToString()
  $consulta = "SELECT count(*) FROM resultados_examen WHERE simulacro_id='$idSimulacro' AND puntaje_centesimos=1000;"
  $notas = $consulta | docker exec -i $pg sh -c 'psql -X -A -t -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
  $codigoNotas = $LASTEXITCODE
  "notas_10_puntos=$notas" | Set-Content -Encoding ascii (Join-Path $evidencia 'postgres.txt')
  $conciliacionCorrecta = $codigoCierre -eq 0 -and $conciliacion.valida -and
    $codigoNotas -eq 0 -and [int]$notas -eq $Usuarios
  if (!(Test-Path (Join-Path $evidencia 'resumen.json')) -or !(Test-Path (Join-Path $evidencia 'metricas.ndjson'))) {
    throw 'Faltan las métricas k6.'
  }
  node (Join-Path $guion 'verificar-evidencia.mjs') $evidencia
  if ($LASTEXITCODE -ne 0) { throw 'La evidencia no pasó la revisión de seguridad.' }
  node (Join-Path $guion 'generar-dashboard.mjs') $evidencia --salida (Join-Path $evidencia 'dashboard.html')
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo generar el dashboard.' }
  Confirmar-ResultadoK6 $codigo $conciliacionCorrecta $evidencia
  Write-Host "Ejecución verificada. Evidencia: $evidencia"
} finally {
  if ($muestreo) { Stop-Job $muestreo; Remove-Job $muestreo }
  if ($muestreoPg) { Stop-Job $muestreoPg; Remove-Job $muestreoPg }
  $OutputEncoding = $encodingAnterior
  foreach ($v in $variables) { [Environment]::SetEnvironmentVariable($v, $anteriores[$v], 'Process') }
  $datos = $null
  $salida = $null
  if (Test-Path -LiteralPath (Join-Path $runtime 'cuentas.json')) {
    Remove-Item -LiteralPath (Join-Path $runtime 'cuentas.json')
  }
  if (Test-Path -LiteralPath $runtime) { Remove-Item -LiteralPath $runtime }
}
