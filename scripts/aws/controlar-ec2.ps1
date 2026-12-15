[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('Start','Stop')][string]$Action,
  [Parameter(Mandatory)][string]$InstanceId,
  [string]$Region = 'us-east-1',
  [string]$Profile = 'evalua-net'
)

$ErrorActionPreference = 'Stop'
function Invoke-Aws([string[]]$Arguments) {
  $output = & aws @Arguments 2>&1
  if ($LASTEXITCODE -ne 0) { throw "AWS CLI falló ($LASTEXITCODE): $output" }
  return $output
}

if ($Action -eq 'Stop') {
  $commandsFile = Join-Path $env:TEMP ("evalua-net-ssm-" + [guid]::NewGuid().ToString('N') + '.json')
  try {
    $json = @{ commands = @('sudo /opt/evalua-net/current/scripts/aws/prevalidar-apagado-seguro.sh') } | ConvertTo-Json -Compress
    [IO.File]::WriteAllText($commandsFile, $json, [Text.UTF8Encoding]::new($false))
    $sent = Invoke-Aws @('ssm','send-command','--profile',$Profile,'--region',$Region,'--instance-ids',$InstanceId,'--document-name','AWS-RunShellScript','--parameters',"file://$commandsFile",'--query','Command.CommandId','--output','text')
    $commandId = ($sent | Select-Object -Last 1).ToString().Trim()
  } finally { Remove-Item -LiteralPath $commandsFile -Force -ErrorAction SilentlyContinue }

  $result = $null
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 5
    try {
      $resultJson = Invoke-Aws @('ssm','get-command-invocation','--profile',$Profile,'--region',$Region,'--command-id',$commandId,'--instance-id',$InstanceId,'--output','json')
      $result = ($resultJson -join "`n") | ConvertFrom-Json
      if ($result.Status -in @('Success','Failed','TimedOut','Cancelled')) { break }
    } catch { }
  }
  if ($null -eq $result -or $result.Status -ne 'Success' -or $result.StandardOutputContent -notmatch 'SAFE_TO_STOP:') {
    $detail = if ($null -eq $result) { 'SSM no devolvió resultado en 5 minutos.' } else { $result.StandardErrorContent + $result.StandardOutputContent }
    throw "Apagado rechazado por preflight; no se detuvo EC2. $detail"
  }
  Write-Output $result.StandardOutputContent.Trim()
  Invoke-Aws @('ec2','stop-instances','--profile',$Profile,'--region',$Region,'--instance-ids',$InstanceId) | Out-Null
  Write-Output 'Solicitud de apagado aceptada. EBS conserva datos y continúa facturándose.'
  return
}

Invoke-Aws @('ec2','start-instances','--profile',$Profile,'--region',$Region,'--instance-ids',$InstanceId) | Out-Null
Invoke-Aws @('ec2','wait','instance-status-ok','--profile',$Profile,'--region',$Region,'--instance-ids',$InstanceId) | Out-Null
$ipOutput = Invoke-Aws @('ec2','describe-instances','--profile',$Profile,'--region',$Region,'--instance-ids',$InstanceId,'--query','Reservations[0].Instances[0].PublicIpAddress','--output','text')
$ip = ($ipOutput | Select-Object -Last 1).ToString().Trim()
Write-Output "EC2 activa. IPv4 actual: $ip"
Write-Output "Después de un cambio de IPv4, comprobar el certificado y la URL HTTPS."
