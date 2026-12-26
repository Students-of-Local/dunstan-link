param([string]$Blood="blood.exe",[string]$Clang="clang.exe",[ValidateSet("x64","arm64")] [string]$Arch="x64",[string]$Output="dsl.exe")
$ErrorActionPreference="Stop"
Set-Location $PSScriptRoot
& $Blood check
if($LASTEXITCODE){throw "Check failed"}
& $Blood test --engine vm
if($LASTEXITCODE){throw "Test failed"}
$ir=Join-Path ([IO.Path]::GetTempPath()) ("dsl-"+[guid]::NewGuid())
$env:BLOOD_CC=(Get-Command $Clang).Source
if ($Arch -eq "arm64") { $triple = "aarch64-w64-windows-gnu" } else { $triple = "x86_64-w64-windows-gnu" }
& $Blood build --target "windows-$Arch" --emit ir -o $ir
if($LASTEXITCODE){throw "IR generation failed"}
$files=(Get-ChildItem $ir -Filter *.ll).FullName
& $Clang --target=$triple -O2 -Wno-override-module $files -o $Output -lsynchronization -lws2_32 -lbcrypt -luserenv -ladvapi32 -lshell32 -lole32 -luuid
if($LASTEXITCODE){throw "Link failed"}
Remove-Item -LiteralPath $ir -Recurse


