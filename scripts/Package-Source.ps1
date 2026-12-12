$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
$destination = Join-Path $projectRoot 'artifacts/SprintForge-Source.zip'
New-Item -ItemType Directory -Path (Split-Path $destination -Parent) -Force | Out-Null
Push-Location $projectRoot
try {
    $files = @(git ls-files --cached --others --exclude-standard | Sort-Object -Unique)
    if ($LASTEXITCODE -ne 0 -or $files.Count -eq 0) { throw 'Run this script in the initialized SprintForge repository.' }
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $stream = [IO.File]::Open($destination, [IO.FileMode]::Create)
    $archive = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in $files) {
            $source = [IO.Path]::GetFullPath((Join-Path $projectRoot $file))
            if (-not $source.StartsWith($projectRoot + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'A source path is outside the workspace.' }
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $source, ('SprintForge/' + $file.Replace('\', '/')), [IO.Compression.CompressionLevel]::Optimal) | Out-Null
        }
    } finally { $archive.Dispose(); $stream.Dispose() }
    Write-Host "Packaged $($files.Count) source files: $destination"
} finally { Pop-Location }
