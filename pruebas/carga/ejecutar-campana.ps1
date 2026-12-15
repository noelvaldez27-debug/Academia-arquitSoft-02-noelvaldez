param(
  [Parameter(Mandatory)][ValidateSet(400,500,600,800,900,1000,1250,1500)][int]$Usuarios,
  [switch]$Autorizado
)
$ErrorActionPreference = 'Stop'
if (!$Autorizado) { throw 'Confirma la ejecución individual con -Autorizado.' }
& (Join-Path $PSScriptRoot 'ejecutar-escalon.ps1') -Usuarios $Usuarios -Autorizado
