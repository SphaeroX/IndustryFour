# Starts everything needed to use IndustryFour locally:
# Docker Desktop (if not running), the database container, pending migrations,
# the API server (port 3000) and the web UI (http://localhost:5173).
# Run it with a double click on start.bat, or: powershell -ExecutionPolicy Bypass -File start.ps1
# Stop with Ctrl+C. The database container keeps running; stop it with: npm run db:down
#
# Messages are German without umlauts on purpose: Windows PowerShell 5.1 reads
# script files without a byte order mark as ANSI.
param(
  # Do not open the browser when the web UI is ready.
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$webUrl = 'http://localhost:5173'
$appPorts = @(3000, 5173)

function Write-Step([string]$text) {
  Write-Host ''
  Write-Host "==> $text" -ForegroundColor Cyan
}

function Stop-WithError([string]$text) {
  Write-Host ''
  Write-Host "FEHLER: $text" -ForegroundColor Red
  exit 1
}

function Test-DockerRunning {
  # Through cmd: Windows PowerShell 5.1 turns redirected error output of a
  # native command into a terminating error when ErrorActionPreference is Stop.
  & cmd /c 'docker info >nul 2>&1'
  return ($LASTEXITCODE -eq 0)
}

function Get-ListeningProcessIds([int[]]$ports) {
  $ids = @()
  foreach ($port in $ports) {
    $found = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    foreach ($connection in $found) { $ids += $connection.OwningProcess }
  }
  return ($ids | Sort-Object -Unique)
}

function Show-DemoAccess {
  # Nacharbeit Demo-Firma: the demo logins, read from .env (docs/architecture.md).
  $values = @{}
  if (Test-Path -LiteralPath '.env') {
    foreach ($line in (Get-Content -LiteralPath '.env')) {
      if ($line -match '^([A-Z][A-Z0-9_]*)=(.*)$') { $values[$Matches[1]] = $Matches[2].Trim() }
    }
  }
  Write-Host ''
  if ($values['I4_DEMO_TENANT'] -eq '0') {
    Write-Host 'Demo-Firma: ausgeschaltet (I4_DEMO_TENANT=0 in .env).'
    return
  }
  $password = $values['I4_DEMO_PASSWORD']
  if (-not $password) { $password = 'schraubendemo26' }
  Write-Host 'Demo-Zugang (Demo-Firma, beim ersten Start angelegt, steht auch auf der Anmeldeseite):' -ForegroundColor Green
  Write-Host '  Geschaeftsfuehrung: geschaeftsfuehrung@demo.sim'
  Write-Host '  Einkauf:            einkauf@demo.sim'
  Write-Host "  Passwort:           $password"
}

# --- 1. Tools -----------------------------------------------------------------
Write-Step 'Pruefe Node.js, npm und Docker'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Stop-WithError 'Node.js fehlt. Bitte Node.js ab Version 26 installieren.'
}
$nodeVersion = (& node --version).TrimStart('v')
if ([int]($nodeVersion.Split('.')[0]) -lt 26) {
  Stop-WithError "Node.js $nodeVersion ist zu alt. Das Projekt braucht Version 26 oder neuer."
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  Stop-WithError 'npm fehlt. Es gehoert zu Node.js.'
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Stop-WithError 'Docker fehlt. Bitte Docker Desktop installieren.'
}
Write-Host "Node.js $nodeVersion, npm und Docker gefunden."

# --- 2. Already running? ------------------------------------------------------
$busy = Get-ListeningProcessIds $appPorts
if ($busy) {
  Write-Host ''
  Write-Host 'Die Anwendung laeuft anscheinend schon (Port 3000 oder 5173 ist belegt).' -ForegroundColor Yellow
  Write-Host "Oberflaeche: $webUrl"
  Show-DemoAccess
  if (-not $NoBrowser) { Start-Process $webUrl }
  exit 0
}

# --- 3. Docker Desktop --------------------------------------------------------
Write-Step 'Pruefe Docker Desktop'
if (-not (Test-DockerRunning)) {
  $candidates = @(
    (Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe')
  )
  $dockerDesktop = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if (-not $dockerDesktop) {
    Stop-WithError 'Docker Desktop laeuft nicht und wurde nicht gefunden. Bitte von Hand starten.'
  }
  Write-Host 'Docker Desktop laeuft nicht. Ich starte es und warte (bis zu 3 Minuten) ...'
  Start-Process -FilePath $dockerDesktop
  $deadline = (Get-Date).AddMinutes(3)
  while (-not (Test-DockerRunning)) {
    if ((Get-Date) -gt $deadline) {
      Stop-WithError 'Docker Desktop antwortet nach 3 Minuten noch nicht. Bitte pruefen und erneut starten.'
    }
    Start-Sleep -Seconds 4
    Write-Host '.' -NoNewline
  }
  Write-Host ''
}
Write-Host 'Docker laeuft.'

# --- 4. .env ------------------------------------------------------------------
Write-Step 'Pruefe .env'
if (-not (Test-Path -LiteralPath '.env')) {
  Copy-Item -LiteralPath '.env.example' -Destination '.env'
  Write-Host '.env aus .env.example angelegt (Werte nur fuer die lokale Entwicklung).'
} else {
  # Add settings that were introduced after the local .env was created. Existing lines stay untouched.
  $existing = Get-Content -LiteralPath '.env' | ForEach-Object { ($_ -split '=', 2)[0].Trim() }
  $missing = Get-Content -LiteralPath '.env.example' |
    Where-Object { $_ -match '^[A-Z][A-Z0-9_]*=' -and ($existing -notcontains ($_ -split '=', 2)[0]) }
  if ($missing) {
    Add-Content -LiteralPath '.env' -Value $missing -Encoding ascii
    Write-Host ('Neue Eintraege aus .env.example ergaenzt: ' + (($missing | ForEach-Object { ($_ -split '=', 2)[0] }) -join ', '))
  } else {
    Write-Host '.env ist vollstaendig.'
  }
}

# --- 5. Dependencies ----------------------------------------------------------
if (-not (Test-Path -LiteralPath 'node_modules')) {
  Write-Step 'Installiere Abhaengigkeiten (npm install, einmalig)'
  & npm install
  if ($LASTEXITCODE -ne 0) { Stop-WithError 'npm install ist fehlgeschlagen.' }
}

# --- 6. Database --------------------------------------------------------------
Write-Step 'Starte die Datenbank (PostgreSQL im Container)'
& npm run db:up
if ($LASTEXITCODE -ne 0) { Stop-WithError 'Die Datenbank ist nicht gestartet (npm run db:up).' }

# --- 7. Browser ---------------------------------------------------------------
$opener = $null
if (-not $NoBrowser) {
  # Opens the browser as soon as web UI and API answer; gives up after two minutes.
  # The API is asked through the web UI's proxy: 401 (not logged in) means it is up,
  # 502 means the web UI is there but the API is still starting.
  $opener = Start-Job -ArgumentList $webUrl -ScriptBlock {
    param($url)
    $deadline = (Get-Date).AddMinutes(2)
    while ((Get-Date) -lt $deadline) {
      $ready = $false
      try {
        Invoke-WebRequest -Uri "$url/api/session" -UseBasicParsing -TimeoutSec 3 | Out-Null
        $ready = $true
      } catch {
        $response = $_.Exception.Response
        if ($response -and [int]$response.StatusCode -eq 401) { $ready = $true }
      }
      if ($ready) {
        Start-Process $url
        return
      }
      Start-Sleep -Seconds 1
    }
  }
}

# --- 8. Application -----------------------------------------------------------
Write-Step 'Starte Server und Oberflaeche (Migrationen laufen automatisch)'
Write-Host "Oberflaeche: $webUrl"
Show-DemoAccess
Write-Host 'Beenden mit Strg+C.'
Write-Host ''
try {
  & npm run dev
} finally {
  if ($opener) { Remove-Job -Job $opener -Force -ErrorAction SilentlyContinue }
  # On Windows the two child processes can survive Ctrl+C. Free the ports again.
  foreach ($processId in (Get-ListeningProcessIds $appPorts)) {
    $process = Get-Process -Id $processId -ErrorAction SilentlyContinue
    if ($process -and $process.ProcessName -eq 'node') {
      Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue
    }
  }
  Write-Host ''
  Write-Host 'Server und Oberflaeche sind beendet. Die Datenbank laeuft weiter (stoppen: npm run db:down).'
}
