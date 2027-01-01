# Builds ble-scan.exe from ble-scan.cs with the C# compiler of the .NET Framework
# (part of every Windows 10/11). Run from anywhere:  powershell -File tools\ble-scan\build.ps1
$ErrorActionPreference = 'Stop'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$facades = "${env:ProgramFiles(x86)}\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8\Facades"
if (-not (Test-Path $facades)) { $facades = "${env:ProgramFiles(x86)}\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.7.2\Facades" }
& $csc /nologo /nowarn:1701 /optimize+ /target:exe /platform:anycpu /out:"$dir\ble-scan.exe" `
  /r:"$env:WINDIR\System32\WinMetadata\Windows.Devices.winmd" `
  /r:"$env:WINDIR\System32\WinMetadata\Windows.Foundation.winmd" `
  /r:"$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\System.Runtime.WindowsRuntime.dll" `
  /r:"$facades\System.Runtime.dll" `
  /r:"$facades\System.Runtime.InteropServices.WindowsRuntime.dll" `
  /r:System.Core.dll "$dir\ble-scan.cs"
if ($LASTEXITCODE -ne 0) { throw "csc failed" }
Get-Item "$dir\ble-scan.exe" | Select-Object Name, Length
