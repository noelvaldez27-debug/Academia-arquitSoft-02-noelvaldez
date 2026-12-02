param(
  [Parameter(Mandatory)][ValidateSet(3,50,100,250,500,1000,1500,2000)][int]$Usuarios,
  [switch]$Autorizado,
  [ValidatePattern('^evalua-campana-k6(?:-[a-z0-9]+)?$')][string]$Proyecto='evalua-campana-k6'
)
$ErrorActionPreference='Stop'
if (!$Autorizado) { throw 'Confirma la autorización del escalón con -Autorizado.' }
if ($env:SEDE_ID -notmatch '^[1-9]\d*$' -or $env:SIMULACRO_ID -notmatch '^[A-Za-z0-9_-]{1,120}$') {
  throw 'Define SEDE_ID y SIMULACRO_ID de un simulacro sintético, publicado y con ventana abierta en el Compose aislado.'
}
$b="$Proyecto-backend-1"
$pg="$Proyecto-postgres-1"
$mq="$Proyecto-rabbitmq-1"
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
if (((docker inspect $b | ConvertFrom-Json).Config.Labels.'com.docker.compose.project') -ne $Proyecto -or
    (docker network inspect "${Proyecto}_default" --format '{{.Internal}}') -ne 'true' -or
    (docker port $b) -or
    (docker exec $b printenv ANALITICA_IA) -ne 'simulada' -or
    (docker exec "$Proyecto-worker-separatas-1" printenv SEPARATAS_IA_PROVEEDOR) -ne 'simulado') {
  throw 'El aislamiento o la configuración simulada no están verificados.'
}
if ($env:ADMIN_SINTETICO_CORREO -notlike '*.invalid' -or !$env:ADMIN_SINTETICO_PASSWORD) {
  throw 'Proporciona las credenciales sintéticas de la ejecución mediante el entorno del proceso.'
}
$fixture=Get-Content -Raw -Encoding UTF8 pruebas/carga/preparar-humo.cjs | docker exec -i -e VUS -e MODO_CAMPANA -e SEDE_ID -e SIMULACRO_ID -e ADMIN_SINTETICO_CORREO -e ADMIN_SINTETICO_PASSWORD $b node -
if ($LASTEXITCODE -ne 0 -or !$fixture) { throw 'No se preparó el conjunto sintético.' }
$datos=$fixture | ConvertFrom-Json
$env:CICLO_ID=$datos.cicloId
$env:SIMULACRO_ID=$datos.simulacroId
$sub="docs/evidencias/campana-k6/vu-$Usuarios-"+(Get-Date -Format 'yyyyMMdd-HHmmss')
$idTemporal=[Guid]::NewGuid().ToString('N')
$e=(New-Item -ItemType Directory (Join-Path ([IO.Path]::GetTempPath()) "evalua-evidencia-$idTemporal")).FullName
$f=(New-Item -ItemType Directory (Join-Path ([IO.Path]::GetTempPath()) "evalua-fixture-$idTemporal")).FullName
$g=(Resolve-Path 'pruebas/carga').Path
$trabajo=$null
try {
  ConvertTo-Json -InputObject @($datos.cuentas) -Compress | Set-Content -Encoding ascii (Join-Path $f 'cuentas.json')
  docker info --format 'cpu={{.NCPU}} mem_bytes={{.MemTotal}} docker={{.ServerVersion}}' | Set-Content (Join-Path $e 'entorno.txt')
  git rev-parse HEAD | Add-Content (Join-Path $e 'entorno.txt')
  docker image inspect grafana/k6:1.0.0 --format '{{index .RepoDigests 0}}' | Add-Content (Join-Path $e 'entorno.txt')
  "VUS=$Usuarios MARCA_SEGUNDOS=$env:MARCA_SEGUNDOS red_interna=true" | Add-Content (Join-Path $e 'entorno.txt')
  $pool=docker exec $b printenv DB_POOL_MAX_API
  "DB_POOL_MAX_API=$pool" | Add-Content (Join-Path $e 'entorno.txt')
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
  docker run --rm --name "$Proyecto-generador" --network "container:$b" --user 0 --mount "type=bind,source=$g,target=/guion,readonly" --mount "type=bind,source=$f,target=/fixture,readonly" --mount "type=bind,source=$e,target=/evidencia" -e VUS -e MARCA_SEGUNDOS -e MODO_HUMO -e API_LOCAL -e AUTORIZAR_CARGA -e USUARIOS_SINTETICOS -e ADMIN_SINTETICO_CORREO -e ADMIN_SINTETICO_PASSWORD -e CICLO_ID -e SIMULACRO_ID grafana/k6:1.0.0 run --out json=/evidencia/metricas.ndjson /guion/simulacro.k6.js
  $codigo=$LASTEXITCODE
  "k6_exit=$codigo" | Set-Content (Join-Path $e 'salida.txt')
  docker ps --filter "label=com.docker.compose.project=$Proyecto" --format '{{.Names}}|{{.Status}}|{{.Ports}}' | Set-Content (Join-Path $e 'servicios.txt')
  docker exec $mq rabbitmqctl list_queues name messages_ready messages_unacknowledged | Set-Content (Join-Path $e 'colas.txt')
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
