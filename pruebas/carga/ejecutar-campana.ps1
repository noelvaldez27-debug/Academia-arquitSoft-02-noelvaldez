param(
    [switch]$Autorizado,
    [ValidateSet(50,100,200,250,300,350,400,450,500,600,650,700,750,800,1000,1300,1500,1600,2000)][int]$Desde = 50,
    [switch]$PerfilEscalable,
    [ValidateSet('evalua-campana-k6-demo','evalua-campana-k6-escalable')][string]$Proyecto = 'evalua-campana-k6-demo',
    [int]$ReplicasApi = 0,
    [int]$WorkersResultados = 0,
    [int]$PoolApi = 0,
    [int]$PoolWorker = 0,
    [int]$PoolScheduler = 10,
    [int]$PoolSeparatas = 10,
    [int]$Hilos = 0
)

$ErrorActionPreference = "Stop"
$criterios = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'criterios-rendimiento.json') | ConvertFrom-Json
$versionCriterios = $criterios.version

if (!$Autorizado) {
    throw "Debes autorizar la campana."
}

$proyecto = $Proyecto
$escalones = @(50,100,200,250,300,350,400,450,500,600,650,700,750,800,1000,1300,1500,1600,2000)
$indice = [Array]::IndexOf($escalones, $Desde)
if ($indice -lt 0) { throw 'El escalón inicial no está en la lista permitida.' }
$escalones = @($escalones[$indice..($escalones.Length - 1)])
if ($PerfilEscalable) {
    if ($ReplicasApi -lt 2 -or $WorkersResultados -lt 1 -or $PoolApi -lt 1 -or $PoolApi -gt 50 -or
        $PoolWorker -lt 1 -or $PoolWorker -gt 50 -or $PoolScheduler -lt 1 -or $PoolScheduler -gt 50 -or
        $PoolSeparatas -lt 1 -or $PoolSeparatas -gt 50 -or $Hilos -lt 1 -or $Hilos -gt 128) {
        throw 'Define réplicas, workers, tamaños de pool e hilos para el perfil escalable.'
    }
    $env:PERF_DB_POOL_MAX_API = [string]$PoolApi
    $env:PERF_DB_POOL_MAX_WORKER = [string]$PoolWorker
    $env:PERF_DB_POOL_MAX_SCHEDULER = [string]$PoolScheduler
    $env:PERF_DB_POOL_MAX_SEPARATAS = [string]$PoolSeparatas
    $env:PERF_UV_THREADPOOL_SIZE = [string]$Hilos
}
if ($env:SEDE_ID -notmatch '^[1-9]\d*$' -or
    $env:PERF_PREGUNTA_VALIDADA_ID -notmatch '^[0-9a-fA-F-]{36}$') {
    throw 'Define SEDE_ID y PERF_PREGUNTA_VALIDADA_ID de una pregunta ficticia y validada del curso Álgebra.'
}

$servicioApi = if ($PerfilEscalable) { 'api-perf' } else { 'backend' }
$backends = @(docker ps --filter "label=com.docker.compose.project=$proyecto" --filter "label=com.docker.compose.service=$servicioApi" --format '{{.Names}}')
$b = $backends | Select-Object -First 1
if (!$b) { throw 'No hay backend en el proyecto aislado elegido.' }

if ((docker network inspect "${proyecto}_default" --format '{{.Internal}}') -ne "true") {
    throw "Red aislada no verificada."
}

$info = docker inspect $b | ConvertFrom-Json

if ($info.Config.Labels.'com.docker.compose.project' -ne $proyecto -or
    !$info.State.Running -or (docker port $b)) {
    throw "Backend aislado no verificado."
}

if ($PerfilEscalable) {
    $workersBase = @(docker ps --filter "label=com.docker.compose.project=$proyecto" --filter 'label=com.docker.compose.service=worker-resultados' --format '{{.Names}}')
    $workersExtra = @(docker ps --filter "label=com.docker.compose.project=$proyecto" --filter 'label=com.docker.compose.service=worker-resultados-perf' --format '{{.Names}}')
    $schedulerActual = @(docker ps --filter "label=com.docker.compose.project=$proyecto" --filter 'label=com.docker.compose.service=backend' --format '{{.Names}}')
    if ($backends.Count -ne $ReplicasApi -or $workersBase.Count -ne 1 -or
        ($workersBase.Count + $workersExtra.Count) -ne $WorkersResultados -or $schedulerActual.Count -ne 1) {
        throw 'El perfil ejecutado no coincide con las réplicas solicitadas o tiene más de un scheduler.'
    }
    $workersActuales = @($workersBase) + @($workersExtra)
    $envBase = (docker inspect $schedulerActual[0] | ConvertFrom-Json).Config.Env
    if ($envBase | Where-Object { $_ -eq 'EVALUA_TRABAJOS_PROGRAMADOS=0' }) {
        throw 'El backend singleton no está ejecutando los trabajos programados.'
    }
    foreach ($nombre in $backends) {
        if ((docker exec $nombre printenv DB_POOL_MAX_API) -ne [string]$PoolApi -or
            (docker exec $nombre printenv UV_THREADPOOL_SIZE) -ne [string]$Hilos -or
            (docker exec $nombre printenv EVALUA_TRABAJOS_PROGRAMADOS) -ne '0') {
            throw 'La configuración real de pools, hilos o scheduler no coincide con los parámetros.'
        }
    }
    foreach ($nombre in $workersActuales) {
        if ((docker exec $nombre printenv DB_POOL_MAX_WORKER) -ne [string]$PoolWorker) {
            throw 'El pool de los workers no coincide con el presupuesto solicitado.'
        }
    }
    $servicioSeparatas = @(docker ps --filter "label=com.docker.compose.project=$proyecto" --filter 'label=com.docker.compose.service=worker-separatas' --format '{{.Names}}')
    $servicioPostgres = @(docker ps --filter "label=com.docker.compose.project=$proyecto" --filter 'label=com.docker.compose.service=postgres' --format '{{.Names}}')
    if ($servicioSeparatas.Count -ne 1 -or $servicioPostgres.Count -ne 1) {
        throw 'El perfil requiere un PostgreSQL y un worker de separatas en el proyecto aislado.'
    }
    function Obtener-VariableContenedor([string]$contenedor, [string]$nombre, [int]$predeterminado) {
    $valor = docker exec $contenedor printenv $nombre

    if ($LASTEXITCODE -ne 0 -or "$valor" -notmatch '^\d+$') {
        throw "No se pudo verificar $nombre en $contenedor"
    }

    $valor = "$valor".Trim()
    Write-Host "Pool verificado: $contenedor | $nombre = $valor"
        if ($valor -notmatch '^\d+$' -or [int]$valor -lt 1) {
            throw "El pool $nombre del contenedor $contenedor no es válido."
        }
        return [int]$valor
    }
    $poolSchedulerReal = Obtener-VariableContenedor $schedulerActual[0] 'DB_POOL_MAX_API' 10
    $poolWorkerBaseReal = Obtener-VariableContenedor $workersBase[0] 'DB_POOL_MAX_WORKER' 10
    $poolSeparatasReal = Obtener-VariableContenedor $servicioSeparatas[0] 'DB_POOL_MAX_WORKER' 10
    if ($poolSchedulerReal -ne $PoolScheduler -or $poolWorkerBaseReal -ne $PoolWorker -or
        $poolSeparatasReal -ne $PoolSeparatas) {
        throw 'Los pools base no coinciden con los valores declarados para el perfil escalable.'
    }
    $salidaMaxPostgres = 'SHOW max_connections;' | docker exec -i $servicioPostgres[0] sh -c 'psql -X -A -t -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
    if ($LASTEXITCODE -ne 0 -or $salidaMaxPostgres -notmatch '^\d+$') {
        throw 'No se pudo consultar max_connections de PostgreSQL.'
    }
    $conexionesMaximas = ($ReplicasApi * $PoolApi) + ($workersExtra.Count * $PoolWorker) +
        $poolSchedulerReal + $poolWorkerBaseReal + $poolSeparatasReal
    $limiteAplicacion = [int]$salidaMaxPostgres - 20
    if ($conexionesMaximas -gt $limiteAplicacion) {
        throw "El presupuesto de pools ($conexionesMaximas) supera el límite seguro ($limiteAplicacion) de PostgreSQL."
    }
}

if ((docker exec $b printenv ANALITICA_IA) -ne "simulada" -or
    (docker exec "$proyecto-worker-separatas-1" printenv SEPARATAS_IA_PROVEEDOR) -ne "simulado") {
    throw "IA simulada no verificada."
}

$config = $info.Config.Env

foreach ($nombre in @("ADMIN_GENERAL_CORREO","ADMIN_GENERAL_PASSWORD")) {
    $valor = ($config | Where-Object {
        ($_ -is [string]) -and $_.StartsWith("$nombre=")
    }) -replace "^[^=]+=",""

    [Environment]::SetEnvironmentVariable(
        $nombre,$valor,"Process"
    )
}

$env:ADMIN_SINTETICO_CORREO = $env:ADMIN_GENERAL_CORREO
$env:ADMIN_SINTETICO_PASSWORD = $env:ADMIN_GENERAL_PASSWORD

if ($env:ADMIN_SINTETICO_CORREO -notlike "*.invalid" -or
    !$env:ADMIN_SINTETICO_PASSWORD) {
    throw "Credenciales sinteticas no verificadas."
}

$env:EVALUA_PERF_INSTRUMENTACION = "0"

Remove-Item Env:CICLO_EXISTENTE_ID -ErrorAction SilentlyContinue

$fecha = Get-Date -Format "yyyyMMdd-HHmmss"
$directorio = ".\docs\evidencias\campana-k6"
$resumen = Join-Path $directorio "campana-$fecha.csv"
$codigoFinal = 0

foreach ($usuarios in $escalones) {

    Write-Host ""
    Write-Host "========================================"
    Write-Host "PRUEBA DE $usuarios USUARIOS"
    Write-Host "========================================"

    $env:USUARIOS_ESCALON = "$usuarios"

    $simulacro = @"
(async () => {
    const base = 'http://127.0.0.1:3000/api';

    const login = await fetch(base + '/usuarios/login', {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({
            correo: process.env.ADMIN_GENERAL_CORREO,
            password: process.env.ADMIN_GENERAL_PASSWORD
        })
    });

    if (!login.ok) throw new Error('Login: ' + login.status);

    const {token} = await login.json();

    async function api(ruta, metodo, datos) {
        const r = await fetch(base + ruta, {
            method: metodo,
            headers: {
                Authorization: 'Bearer ' + token,
                'Content-Type': 'application/json'
            },
            body: datos === undefined
                ? undefined
                : JSON.stringify(datos)
        });

        if (!r.ok) {
            throw new Error(ruta + ': ' + r.status);
        }

        const texto = await r.text();
        return texto ? JSON.parse(texto) : null;
    }

    const ciclos = await api('/usuarios/ciclos','GET');

    for (const ciclo of ciclos) {
        if (!ciclo.cerradoEn &&
            /^Ciclo k6 sint.tico/i.test(ciclo.nombre)) {
            await api(
                '/usuarios/ciclos/' + ciclo.id + '/cierre',
                'POST'
            );
        }
    }

    const ruta = '/banco-preguntas/simulacros';

    const sim = await api(ruta,'POST',{
        nombre: 'K6 ' + process.env.USUARIOS_ESCALON
            + ' usuarios ' + crypto.randomUUID(),
        duracionMinutos: 60,
        preguntas: [],
        sedeId: process.env.SEDE_ID
    });

    await api(
        ruta + '/' + sim.id + '/cursos/algebra/cantidad',
        'PUT',
        {sedeId:process.env.SEDE_ID,cantidad:1}
    );

    await api(
        ruta + '/' + sim.id + '/cursos/algebra/seleccion',
        'PUT',
        {
            preguntaIds:[process.env.PERF_PREGUNTA_VALIDADA_ID]
        }
    );

    const inicio = Date.now() + 30000;

    await api(
        ruta + '/' + sim.id + '/programacion',
        'PUT',
        {
            sedeId:process.env.SEDE_ID,
            inicio:new Date(inicio).toISOString(),
            fin:new Date(inicio+7200000).toISOString()
        }
    );

    await api(
        ruta + '/' + sim.id + '/publicar',
        'POST'
    );

    await new Promise(r => setTimeout(
        r,Math.max(0,inicio-Date.now()+2000)
    ));

    console.log(sim.id);

})().catch(e => {
    console.error(e.message);
    process.exitCode = 1;
});
"@ | docker exec -i -e USUARIOS_ESCALON -e SEDE_ID -e PERF_PREGUNTA_VALIDADA_ID $b node -

    if ($LASTEXITCODE -ne 0 -or
        "$simulacro" -notmatch '^[0-9a-fA-F-]{36}$') {
        throw "No se pudo preparar el simulacro."
    }

    $env:SIMULACRO_ID = "$simulacro"

    Write-Host "Simulacro preparado: $simulacro"

    $motor = (Get-Process -Id $PID).Path
    $argumentos = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '.\pruebas\carga\ejecutar-escalon.ps1',
        '-Usuarios', [string]$usuarios, '-Proyecto', $proyecto, '-Autorizado')
    if ($PerfilEscalable) { $argumentos += '-PerfilEscalable' }
    & $motor @argumentos

    $codigo = $LASTEXITCODE

    $estado = if ($codigo -eq 0) {
        "APROBADO"
    } elseif ($codigo -eq 99) {
        "NO APROBADO"
    } else {
        "ERROR DE EJECUCION"
    }

    [PSCustomObject]@{
        Usuarios = $usuarios
        VersionCriterios = $versionCriterios
        Simulacro = $simulacro
        Codigo = $codigo
        Estado = $estado
        Fecha = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
        Perfil = if ($PerfilEscalable) { 'escalable' } else { 'base' }
        ReplicasApi = if ($PerfilEscalable) { $ReplicasApi } else { 1 }
        WorkersResultados = if ($PerfilEscalable) { $WorkersResultados } else { 1 }
        PoolTotalMaximo = if ($PerfilEscalable) { $conexionesMaximas } else { 'base' }
        PoolScheduler = if ($PerfilEscalable) { $PoolScheduler } else { 'base' }
        PoolSeparatas = if ($PerfilEscalable) { $PoolSeparatas } else { 'base' }
    } | Export-Csv $resumen -Append -NoTypeInformation

    Write-Host "Resultado: $estado"

    if ($codigo -ne 0) {
        Write-Warning "Campana detenida en $usuarios usuarios."
        $codigoFinal = $codigo
        break
    }

    Start-Sleep -Seconds 30
}

Write-Host ""
Write-Host "RESUMEN DE LA CAMPANA"
Import-Csv $resumen | Format-Table -AutoSize

Write-Host "Archivo de resumen: $resumen"
exit $codigoFinal
