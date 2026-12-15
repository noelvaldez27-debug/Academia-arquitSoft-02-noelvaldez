$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'resultado-k6.ps1')
if (!(Test-ConciliableK6 0) -or !(Test-ConciliableK6 99) -or (Test-ConciliableK6 1)) {
  throw 'Clasificación de códigos incorrecta.'
}
Confirmar-ResultadoK6 0 $true 'prueba'
foreach ($caso in @(@(99, $true), @(99, $false), @(0, $false), @(1, $true))) {
  $fallo = $false
  try { Confirmar-ResultadoK6 $caso[0] $caso[1] 'prueba' } catch { $fallo = $true }
  if (!$fallo) { throw 'Se aceptó un resultado fallido.' }
}
Write-Output 'Resultado k6: 5 casos verificados.'
