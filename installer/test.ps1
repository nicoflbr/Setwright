# Installs the freshly built setup without any window, starts the program and uninstalls it again.
# Meant for CI and test machines: refuses to run where Setwright is already installed or has data.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$setup = (Get-ChildItem "$root\build\release\setwright-*-setup.exe").FullName
$app = "$env:LOCALAPPDATA\Programs\Setwright"
$data = "$([Environment]::GetFolderPath('MyDocuments'))\Setwright"
$shortcut = "$([Environment]::GetFolderPath('Programs'))\Setwright.lnk"
$url = 'http://127.0.0.1:47991/api/state'
function Assert([bool]$condition, [string]$text) { if (-not $condition) { throw "FAILED: $text" }; Write-Host "ok: $text" }
function Invoke-Hidden([string]$file, [string[]]$arguments) { Start-Process $file $arguments -Wait }
function Wait-Gone { for ($i = 0; $i -lt 50 -and (Test-Path $app); $i++) { Start-Sleep -Milliseconds 200 } }

if ((Test-Path $app) -or (Test-Path $data)) { throw 'Setwright is already installed or has data on this machine.' }
$silent = '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'
Invoke-Hidden $setup $silent
Assert ((Test-Path "$app\Setwright.exe") -and (Test-Path $shortcut)) 'installed with a Start menu entry'

Start-Process "$app\Setwright.exe" '--serve', '--port', '47991'
$state = $null
for ($i = 0; $i -lt 100 -and -not $state; $i++) { try { $state = Invoke-RestMethod $url -TimeoutSec 2 } catch { Start-Sleep -Milliseconds 200 } }
Assert ($state.plans.Count -eq 3) 'starts and creates the starter plans'
Invoke-Hidden "$app\Setwright.exe" @('--quit', '--port', '47991')

# An update from inside the program: the setup replaces the files and starts the program again
Start-Process $setup ($silent + '/RELAUNCH=1')
$answer = $null
for ($i = 0; $i -lt 300 -and -not $answer; $i++) { try { $answer = Invoke-RestMethod 'http://127.0.0.1:47811/api/ping' -TimeoutSec 2 } catch { Start-Sleep -Milliseconds 200 } }
Assert ($answer.app -eq 'setwright') 'updated over itself and started again'
Invoke-Hidden "$app\Setwright.exe" @('--quit')
for ($i = 0; $i -lt 100 -and (Get-Process Setwright, 'setwright-*' -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 200 }
Assert (-not (Get-Process Setwright -ErrorAction SilentlyContinue)) 'closed again'

Invoke-Hidden "$app\unins000.exe" $silent
Wait-Gone
Assert ((-not (Test-Path $app)) -and (-not (Test-Path $shortcut)) -and (Test-Path "$data\Plans.xlsx")) 'uninstalled, plans kept'

Invoke-Hidden $setup $silent
Invoke-Hidden "$app\unins000.exe" ($silent + '/REMOVEDATA=1')
Wait-Gone
Assert ((-not (Test-Path $app)) -and (-not (Test-Path $data)) -and (-not (Test-Path "$env:LOCALAPPDATA\Setwright"))) 'uninstalled with all data'

# The same with a data folder of the user's choice, which also holds a file that is not from Setwright
$chosen = "$env:TEMP\Setwright chosen"
New-Item -ItemType Directory "$chosen\Backups" -Force | Out-Null
foreach ($name in 'settings.json', 'workouts.csv', 'mine.txt') { Set-Content "$chosen\$name" '{}' }
New-Item 'HKCU:\Software\Setwright' -Force | Out-Null
Set-ItemProperty 'HKCU:\Software\Setwright' DataFolder $chosen
Invoke-Hidden $setup $silent
Invoke-Hidden "$app\unins000.exe" $silent
Wait-Gone
Assert ((Test-Path "$chosen\workouts.csv") -and (Test-Path 'HKCU:\Software\Setwright')) 'uninstalled, chosen data folder kept'
Invoke-Hidden $setup $silent
Invoke-Hidden "$app\unins000.exe" ($silent + '/REMOVEDATA=1')
Wait-Gone
$left = (Get-ChildItem $chosen).Name -join ','
Assert (($left -eq 'mine.txt') -and (-not (Test-Path 'HKCU:\Software\Setwright'))) 'uninstalled with the chosen data folder, other files kept'
Remove-Item $chosen -Recurse -Force
