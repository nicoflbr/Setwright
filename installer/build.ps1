# Builds the program, the Windows installer and the portable zip, and puts them with SHA256SUMS.txt into build\release.
# Needs Python 3.11 or newer and Inno Setup 6: winget install JRSoftware.InnoSetup
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$version = (Select-String -Path "$root\setwright\__init__.py" -Pattern '__version__ = "(.+)"').Matches[0].Groups[1].Value
$iscc = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) { throw 'Inno Setup 6 not found: winget install JRSoftware.InnoSetup' }

function Invoke-Checked([string]$program, [string[]]$arguments) {
    # Tools report progress on stderr, which must not count as an error in Windows PowerShell.
    $before = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & $program @arguments
    $code = $LASTEXITCODE
    $ErrorActionPreference = $before
    if ($code -ne 0) { throw "$program failed with exit code $code" }
}

Push-Location $root
try {
    $python = "$root\build\venv\Scripts\python.exe"
    if (-not (Test-Path $python)) { Invoke-Checked 'python' @('-m', 'venv', "$root\build\venv") }
    Invoke-Checked $python @('-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '-r', "$PSScriptRoot\requirements.txt")
    foreach ($old in 'dist', 'release') { if (Test-Path "$root\build\$old") { Remove-Item "$root\build\$old" -Recurse -Force } }
    Invoke-Checked $python @('-m', 'PyInstaller', '--noconfirm', '--log-level', 'WARN', '--distpath', "$root\build\dist", '--workpath', "$root\build\work", "$PSScriptRoot\setwright.spec")

    $app = "$root\build\dist\Setwright"
    Copy-Item "$root\LICENSE" "$app\LICENSE.txt"
    Copy-Item "$root\README.md" "$app\README.md"
    $home_ = & $python -c "import sys; print(sys.base_prefix)"
    Copy-Item "$home_\LICENSE.txt" "$app\LICENSE-Python.txt"

    Invoke-Checked $iscc @('/Qp', "/DAppVersion=$version", "$PSScriptRoot\setwright.iss")
    $release = "$root\build\release"
    $setup = "setwright-$version-setup.exe"
    $zip = "setwright-$version-windows-x64.zip"
    Compress-Archive -Path $app -DestinationPath "$release\$zip"
    $sums = foreach ($f in $setup, $zip) { '{0}  {1}' -f (Get-FileHash "$release\$f" -Algorithm SHA256).Hash.ToLower(), $f }
    [IO.File]::WriteAllLines("$release\SHA256SUMS.txt", $sums)
    Write-Host "Release files in $release"
} finally { Pop-Location }
