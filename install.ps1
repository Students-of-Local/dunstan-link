& {
    $ErrorActionPreference = 'Stop'
    $base = 'https://github.com/Students-of-Local/dunstan-link/releases/download/v0.2.0'
    $cpu = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
    $arch = switch ($cpu) {
        'AMD64' { 'x64' }
        'ARM64' { 'arm64' }
        default { throw 'Requires Windows x64 or ARM64.' }
    }
    $name = "dsl-windows-$arch.zip"
    $dest = if ($env:DSL_BIN_DIR) { $env:DSL_BIN_DIR } else { Join-Path $HOME '.local\bin' }
    New-Item -ItemType Directory -Path $dest -Force | Out-Null
    $dest = (Resolve-Path -LiteralPath $dest).Path
    $temp = Join-Path $dest ('.dsl-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $temp | Out-Null
    try {
        $zip = Join-Path $temp $name
        $checks = Join-Path $temp 'SHA256SUMS'
        Invoke-WebRequest -UseBasicParsing -Uri "$base/$name" -OutFile $zip
        Invoke-WebRequest -UseBasicParsing -Uri "$base/SHA256SUMS" -OutFile $checks
        $entries = @(Get-Content -LiteralPath $checks | Where-Object { ($_ -split '\s+')[1] -eq $name })
        if ($entries.Count -ne 1 -or ($entries[0] -split '\s+')[0] -ne (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash) {
            throw 'Checksum mismatch'
        }
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $archive = [IO.Compression.ZipFile]::OpenRead($zip)
        try {
            [IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry("dsl.exe"),(Join-Path $temp "dsl.exe"))
        } finally { $archive.Dispose() }
        $binary = Join-Path $temp 'dsl.exe'
        & $binary --version
        if ($LASTEXITCODE -ne 0) { throw 'Native executable check failed.' }
        Move-Item -LiteralPath $binary -Destination (Join-Path $dest 'dsl.exe') -Force
        if (-not $env:DSL_BIN_DIR) {
            $userPath = [Environment]::GetEnvironmentVariable('Path','User')
            if (($userPath -split ';') -notcontains $dest) {
                [Environment]::SetEnvironmentVariable('Path',($userPath.TrimEnd(';') + ';' + $dest),'User')
            }
            if (($env:Path -split ';') -notcontains $dest) { $env:Path = "$dest;$env:Path" }
        }
        Write-Host "Installed $dest\dsl.exe"
    } finally {
        foreach ($file in @($name,'SHA256SUMS','dsl.exe')) {
            $path = Join-Path $temp $file
            if (Test-Path -LiteralPath $path -PathType Leaf) { Remove-Item -LiteralPath $path }
        }
        [IO.Directory]::Delete($temp)
    }
}

