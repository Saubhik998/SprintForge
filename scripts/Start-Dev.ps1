param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$portableNode = Join-Path $projectRoot '.tools/node_modules/node/bin/node.exe'
$nodeExecutable = if (Test-Path -LiteralPath $portableNode) { $portableNode } else { (Get-Command node).Source }
if ((& $nodeExecutable --version) -notmatch '^v24\.') { throw 'Node 24 is required. Install Node 24 LTS, or run npm install --prefix .tools node@24 from the repository root.' }
$env:PATH = (Split-Path $nodeExecutable -Parent) + ';' + $env:PATH
$npmCli = Join-Path (Split-Path (Get-Command npm).Source -Parent) 'node_modules/npm/bin/npm-cli.js'
foreach ($port in @(5080, 5173)) { if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Port $port is already in use. Stop the existing process first." } }
Push-Location $projectRoot
try {
    if (-not $SkipBuild) { dotnet build -c Release; if ($LASTEXITCODE -ne 0) { throw 'Backend build failed.' } }
    if (-not (Test-Path -LiteralPath 'frontend/node_modules')) {
        & $nodeExecutable $npmCli ci --prefix frontend
        if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed.' }
    }
    $logDirectory = Join-Path $projectRoot 'artifacts/run'
    New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
    $env:ASPNETCORE_ENVIRONMENT = 'Development'
    if (-not $env:Mongo__ConnectionString) { $env:Mongo__ConnectionString = 'mongodb://127.0.0.1:27017' }
    if (-not $env:Mongo__Database) { $env:Mongo__Database = 'sprintforge_dev' }
    $env:App__AllowedOrigin = 'http://localhost:5173'
    $assembly = Join-Path $projectRoot 'backend/src/SprintForge.Api/bin/Release/net10.0/SprintForge.Api.dll'
    $backendProcess = Start-Process -FilePath (Get-Command dotnet).Source -ArgumentList @("`"$assembly`"", '--urls', 'http://127.0.0.1:5080') -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logDirectory 'backend.log') -RedirectStandardError (Join-Path $logDirectory 'backend.error.log')
    $viteEntry = Join-Path $projectRoot 'frontend/node_modules/vite/bin/vite.js'
    $frontendProcess = Start-Process -FilePath $nodeExecutable -ArgumentList @("`"$viteEntry`"", '--host', 'localhost', '--port', '5173', '--strictPort', '--bypass-lock') -WorkingDirectory (Join-Path $projectRoot 'frontend') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logDirectory 'frontend.log') -RedirectStandardError (Join-Path $logDirectory 'frontend.error.log')
    @{ Backend = $backendProcess.Id; Frontend = $frontendProcess.Id } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $logDirectory 'processes.json')
    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        $backendProcess.Refresh(); $frontendProcess.Refresh()
        if ($backendProcess.HasExited -or $frontendProcess.HasExited) { throw "A service exited during startup. Inspect $logDirectory." }
        try { $null = Invoke-RestMethod 'http://127.0.0.1:5080/health/ready' -TimeoutSec 2; $null = Invoke-WebRequest 'http://localhost:5173' -UseBasicParsing -TimeoutSec 2; $ready = $true; break } catch { Start-Sleep -Milliseconds 500 }
    }
    if (-not $ready) { throw "Services did not become ready. Inspect $logDirectory." }
    Write-Host 'SprintForge is running at http://localhost:5173'
    Write-Host 'Stop with: powershell -ExecutionPolicy Bypass -File scripts/Stop-Dev.ps1'
} finally { Pop-Location }
