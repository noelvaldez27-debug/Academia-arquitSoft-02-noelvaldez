function Test-ConciliableK6([int]$Codigo) {
  return $Codigo -in @(0, 99)
}

function Confirmar-ResultadoK6([int]$Codigo, [bool]$ConciliacionCorrecta, [string]$Evidencia) {
  if ($Codigo -eq 99) { throw "k6 incumplió umbrales (99). Conciliación y evidencia: $Evidencia" }
  if ($Codigo -ne 0) { throw "k6 terminó con código $Codigo. Evidencia: $Evidencia" }
  if (!$ConciliacionCorrecta) { throw "Conciliación incompleta. Evidencia: $Evidencia" }
}
