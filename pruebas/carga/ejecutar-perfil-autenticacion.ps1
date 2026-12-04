param(
  [Parameter(Mandatory)][ValidateSet(10,20)][int]$Pool,
  [Parameter(Mandatory)][ValidateSet(4,8)][int]$UVThreadPool,
  [Parameter(Mandatory)][ValidatePattern('^[1-9]\d*$')][string]$SedeId,
  [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9_-]{1,120}$')][string]$SimulacroId,
  [ValidatePattern('^$|^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$')][string]$CicloExistenteId='',
  [switch]$Autorizado
)
$ErrorActionPreference='Stop'
$nombresEntorno=@('ADMIN_SINTETICO_CORREO','ADMIN_SINTETICO_PASSWORD','SEDE_ID','SIMULACRO_ID',
  'CICLO_EXISTENTE_ID','VUS','MODO_CAMPANA','ANALITICA_IA','SEPARATAS_IA_PROVEEDOR',
  'DB_POOL_MAX_API','UV_THREADPOOL_SIZE')
$entornoAnterior=@{}
foreach ($nombre in $nombresEntorno) {
  $entornoAnterior[$nombre]=[Environment]::GetEnvironmentVariable($nombre,'Process')
}
try {
  if (!$Autorizado) { throw 'Confirma la autorización del perfil con -Autorizado.' }
  $Proyecto='evalua-campana-k6-demo'
  $b="$Proyecto-backend-1"
  $worker="$Proyecto-worker-separatas-1"
  $metadatos=docker inspect $b | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0 -or $metadatos.Config.Labels.'com.docker.compose.project' -ne $Proyecto -or
      (docker network inspect "${Proyecto}_default" --format '{{.Internal}}') -ne 'true' -or
      (docker port $b) -or (docker exec $b printenv ANALITICA_IA) -ne 'simulada' -or
      (docker exec $worker printenv SEPARATAS_IA_PROVEEDOR) -ne 'simulado') {
    throw 'Aislamiento, etiquetas e IA simulada requeridos.'
  }
  $contenedoresProyecto=@(docker ps -aq --filter "label=com.docker.compose.project=$Proyecto")
  if (!$contenedoresProyecto.Count) { throw 'No hay contenedores del proyecto aislado verificado.' }
  foreach ($idContenedor in $contenedoresProyecto) {
    if (docker port $idContenedor) { throw 'El proyecto aislado no debe publicar puertos en el host.' }
  }
  $config=$metadatos.Config.Env
  $correoDato=$config | Where-Object { $_.StartsWith('ADMIN_GENERAL_CORREO=') }
  $passwordDato=$config | Where-Object { $_.StartsWith('ADMIN_GENERAL_PASSWORD=') }
  if (!$correoDato -or !$correoDato.EndsWith('.invalid') -or !$passwordDato) {
    throw 'El perfil requiere una cuenta administrativa sintética .invalid.'
  }

  $env:ADMIN_SINTETICO_CORREO=$correoDato.Substring('ADMIN_GENERAL_CORREO='.Length)
  $env:ADMIN_SINTETICO_PASSWORD=$passwordDato.Substring('ADMIN_GENERAL_PASSWORD='.Length)
  $env:SEDE_ID=$SedeId
  $env:SIMULACRO_ID=$SimulacroId
  $env:CICLO_EXISTENTE_ID=$CicloExistenteId
  $env:VUS='10'
  $env:MODO_CAMPANA='no'
  $env:ANALITICA_IA='simulada'
  $env:SEPARATAS_IA_PROVEEDOR='simulado'
  $env:DB_POOL_MAX_API=[string]$Pool
  $env:UV_THREADPOOL_SIZE=[string]$UVThreadPool

  $base=@('-p',$Proyecto,'-f','docker-compose.yml','-f','pruebas/carga/compose.aislado.yml',
    '-f','pruebas/carga/compose.threadpool.yml')
  docker compose @base up -d --wait --wait-timeout 90
  if ($LASTEXITCODE -ne 0) { throw 'No se inició el proyecto aislado de perfil.' }

  $fixture=Get-Content -Raw -Encoding UTF8 pruebas/carga/preparar-humo.cjs |
    docker exec -i -e VUS -e MODO_CAMPANA -e SEDE_ID -e SIMULACRO_ID -e CICLO_EXISTENTE_ID `
      -e ADMIN_SINTETICO_CORREO -e ADMIN_SINTETICO_PASSWORD $b node -
  if ($LASTEXITCODE -ne 0 -or !$fixture) { throw 'No se prepararon las cuentas sintéticas para el simulacro indicado.' }
  $archivo=Get-Content -Raw -Encoding UTF8 pruebas/carga/perfilar-autenticacion.cjs
  $datos=ConvertTo-Json -InputObject @(($fixture | ConvertFrom-Json).cuentas) -Compress
  $salida=(New-Item -ItemType Directory -Force ("docs/evidencias/campana-k6/autenticacion-uv$UVThreadPool-db$Pool-"+
    (Get-Date -Format 'yyyyMMdd-HHmmss'))).FullName
  $nl=[Environment]::NewLine
  foreach ($modo in 'perfil','sin-perfil') {
    $compose=$base
    if ($modo -eq 'perfil') { $compose+=@('-f','pruebas/carga/compose.perfil.yml') }
    docker compose @compose up -d --wait --wait-timeout 90
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo reiniciar el proyecto aislado para el perfil.' }
    $script=$archivo+$nl+"ejecutar("+$datos+").catch(error=>{ console.error(error.name); process.exitCode=1; });"
    $script | docker exec -i $b node - | Set-Content -Encoding UTF8 (Join-Path $salida "$modo.json")
    if ($LASTEXITCODE -ne 0) { throw 'No terminó la medición sintética de autenticación.' }
    if ($modo -eq 'perfil') {
      docker logs $b 2>&1 | Where-Object { $_ -like 'PERFIL_K6 *' } |
        ForEach-Object { $_.Substring(10) } | Set-Content -Encoding UTF8 (Join-Path $salida 'perfil-backend.ndjson')
    }
  }
  ($archivo+$nl+"medirCostoBcryptAislado().then(resultado=>console.log(JSON.stringify(resultado))).catch(error=>{ console.error(error.name); process.exitCode=1; });") |
    docker exec -i $b node - | Set-Content -Encoding UTF8 (Join-Path $salida 'bcrypt-cpu.json')
  if ($LASTEXITCODE -ne 0) { throw 'No terminó la medición aislada de bcrypt.' }
  "db_pool=$Pool uv_threadpool=$UVThreadPool proyecto=$Proyecto sede=$SedeId simulacro=$SimulacroId evidencia=$salida"
} finally {
  foreach ($nombre in $nombresEntorno) {
    [Environment]::SetEnvironmentVariable($nombre,$entornoAnterior[$nombre],'Process')
  }
}
