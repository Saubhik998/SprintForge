$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
$processFile = Join-Path $projectRoot 'artifacts/run/processes.json'
if (-not (Test-Path -LiteralPath $processFile)) { Write-Host 'No recorded SprintForge processes.'; exit 0 }
$recorded = Get-Content -LiteralPath $processFile -Raw | ConvertFrom-Json
foreach ($processId in @($recorded.Backend, $recorded.Frontend)) {
    $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $processId" -ErrorAction SilentlyContinue
    if ($processInfo -and $processInfo.CommandLine.IndexOf($projectRoot, [StringComparison]::OrdinalIgnoreCase) -ge 0) { Stop-Process -Id $processId; Write-Host "Stopped SprintForge process $processId." }
    elseif ($processInfo) { Write-Warning "Process $processId no longer belongs to this workspace; left running." }
}
Remove-Item -LiteralPath $processFile
