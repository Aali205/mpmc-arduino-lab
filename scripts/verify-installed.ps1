# Checks a per-user installation of the MPMC Arduino Lab without the network:
#  1. the installed files are complete (toolchain, encrypted solutions, guide, no plain sketches)
#  2. the shipped arduino-cli compiles a sketch with a dead HTTP proxy (no network possible)
#  3. the app starts and shows its window
# Usage:  powershell -ExecutionPolicy Bypass -File scripts/verify-installed.ps1
$ErrorActionPreference = 'Stop'
$app = Join-Path $env:LOCALAPPDATA 'Programs\MPMC Arduino Lab'
$res = Join-Path $app 'resources'
$ok = $true
function Check($name, $cond) { if ($cond) { Write-Host "ok    $name" } else { Write-Host "FAIL  $name"; $script:ok = $false } }

Check 'app exe'             (Test-Path (Join-Path $app 'MPMC Arduino Lab.exe'))
Check 'app.asar'            (Test-Path (Join-Path $res 'app.asar'))
Check 'arduino-cli.exe'     (Test-Path (Join-Path $res 'vendor\arduino-cli\arduino-cli.exe'))
Check 'avr core'            (Test-Path (Join-Path $res 'vendor\arduino-data\packages\arduino\hardware\avr'))
Check 'avr-gcc'             (Test-Path (Join-Path $res 'vendor\arduino-data\packages\arduino\tools\avr-gcc'))
Check 'no avrdude shipped'  (-not (Test-Path (Join-Path $res 'vendor\arduino-data\packages\arduino\tools\avrdude')))
# arduino-cli creates an empty staging folder on first run; the installer must not ship downloads in it
Check 'no staging shipped'  (@(Get-ChildItem (Join-Path $res 'vendor\arduino-data\staging') -Recurse -Force -ErrorAction SilentlyContinue).Count -eq 0)
Check 'solutions.enc'       (Test-Path (Join-Path $res 'assets\solutions.enc'))
# the Arduino core ships library example .ino files; only our numbered solutions must be absent
Check 'no plain solutions'  (-not (Get-ChildItem -Path $app -Recurse -Filter '*.ino' -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^\d\d-' -or (Select-String -Path $_.FullName -Pattern 'Experiment \d+:' -Quiet) }))
Check 'teacher guide'       (Test-Path (Join-Path $res 'TEACHER_GUIDE.md'))
Check 'licences'            (Test-Path (Join-Path $res 'THIRD_PARTY_LICENSES.md'))

# 2. compile with the shipped toolchain, network impossible (dead proxy, updater off)
$work = Join-Path $env:TEMP ('mpmc-verify-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path (Join-Path $work 'sketch') -Force | Out-Null
Set-Content -Path (Join-Path $work 'sketch\sketch.ino') -Encoding ascii -Value "void setup(){pinMode(13,OUTPUT);Serial.begin(9600);}`nvoid loop(){digitalWrite(13,HIGH);delay(500);digitalWrite(13,LOW);delay(500);}"
$env:HTTP_PROXY = 'http://127.0.0.1:9'; $env:HTTPS_PROXY = 'http://127.0.0.1:9'
$env:ARDUINO_DIRECTORIES_DATA = Join-Path $res 'vendor\arduino-data'
$env:ARDUINO_DIRECTORIES_DOWNLOADS = Join-Path $work 'downloads'
$env:ARDUINO_DIRECTORIES_USER = Join-Path $work 'user'
$env:ARDUINO_UPDATER_ENABLE_NOTIFICATION = 'false'; $env:ARDUINO_METRICS_ENABLED = 'false'
$cli = Join-Path $res 'vendor\arduino-cli\arduino-cli.exe'
$sw = [Diagnostics.Stopwatch]::StartNew()
$out = & $cli compile --fqbn arduino:avr:mega --format json --no-color --output-dir (Join-Path $work 'out') (Join-Path $work 'sketch') 2>$null | Out-String
$sw.Stop()
$json = $null; try { $json = $out | ConvertFrom-Json } catch {}
Check ("offline compile ({0:n1} s)" -f $sw.Elapsed.TotalSeconds) ($json -and $json.success -eq $true -and (Test-Path (Join-Path $work 'out\sketch.ino.hex')))
Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue

# 3. the app starts and opens its window
$exe = Join-Path $app 'MPMC Arduino Lab.exe'
$p = Start-Process -FilePath $exe -PassThru
$title = ''
for ($i = 0; $i -lt 40 -and -not $title; $i++) { Start-Sleep -Milliseconds 500; $p.Refresh(); $title = $p.MainWindowTitle }
Check "window opened ('$title')" ($title -like '*MPMC*')
Start-Sleep -Seconds 2
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
New-Item -ItemType Directory -Force -Path '.tmp' | Out-Null
$bmp.Save((Resolve-Path '.tmp').Path + '\installed-app.png'); $g.Dispose(); $bmp.Dispose()
Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
Write-Host ("screenshot: .tmp\installed-app.png")
if ($ok) { Write-Host 'INSTALLED APP OK'; exit 0 } else { Write-Host 'INSTALLED APP FAILED'; exit 1 }

