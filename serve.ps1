#requires -version 5
<#
  Dids rootdids.github.io local host — one-shot launcher.

  Picks your LAN IPv4 that the PS4 can reach, prints the URL to type into
  the console browser, and serves this folder on TCP 9090 via Python's
  stdlib http.server (no dependencies).

  Usage:
      powershell -ExecutionPolicy Bypass -File .\serve.ps1
  or just:
      .\serve.ps1

  Press Ctrl+C to stop.

  On first run Windows Firewall may prompt. Tick BOTH "Private networks"
  and leave "Public" unticked. If you missed the prompt, add a rule once:
      netsh advfirewall firewall add rule name="Dids PS4 Host 9090" ^
          dir=in action=allow protocol=TCP localport=9090
#>

param(
    [int]$Port = 9090,
    [switch]$BindAll
)

$ErrorActionPreference = 'Stop'
$ScriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptRoot

# --- locate python ---------------------------------------------------------
$python = (Get-Command python  -ErrorAction SilentlyContinue).Source
if (-not $python) { $python = (Get-Command py -ErrorAction SilentlyContinue).Source }
if (-not $python) {
    Write-Host "python not found. Install Python 3 first:" -ForegroundColor Red
    Write-Host "    winget install Python.Python.3.12"       -ForegroundColor Yellow
    exit 1
}

# --- pick the LAN IPv4 the PS4 will actually reach -------------------------
# Rule: prefer an UP adapter whose address is private (10/8, 172.16/12, 192.168/16),
# skip APIPA (169.254/16), tunnels, vEthernet and loopback.
function Get-LanIPv4 {
    $all = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.PrefixOrigin -ne 'WellKnown' -and $_.IPAddress -ne '127.0.0.1' } |
        Where-Object {
            $_.IPAddress -match '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)'
        } |
        Where-Object { $_.IPAddress -notmatch '^169\.254\.' }

    foreach ($a in $all) {
        $if = Get-NetAdapter -InterfaceIndex $a.InterfaceIndex -ErrorAction SilentlyContinue
        if ($if -and $if.Status -eq 'Up' `
                -and $if.Name -notmatch 'vEthernet|Loopback|Tunnel|Hyper-V|WSL') {
            return @{ ip=$a.IPAddress; adapter=$if.Name }
        }
    }
    return $null
}

$lan = Get-LanIPv4
if ($null -eq $lan) {
    Write-Host "No usable LAN IPv4 found. Plug in or join Wi-Fi first." -ForegroundColor Red
    exit 1
}

# --- banner ----------------------------------------------------------------
$lane     = "dids1405"
$landing  = "http://$($lan.ip):$Port/$lane/"
$root     = "http://$($lan.ip):$Port/"

Write-Host ""
Write-Host "========================================================" -ForegroundColor DarkCyan
Write-Host "  Dids rootdids.github.io local host"                      -ForegroundColor White
Write-Host "  adapter : $($lan.adapter)"                               -ForegroundColor DarkGray
Write-Host "  bind IP : $(if ($BindAll) {'0.0.0.0 (all adapters)'} else {$lan.ip})" -ForegroundColor DarkGray
Write-Host "  port    : $Port"                                         -ForegroundColor DarkGray
Write-Host "  root    : $ScriptRoot"                                   -ForegroundColor DarkGray
Write-Host "--------------------------------------------------------" -ForegroundColor DarkCyan
Write-Host "  On the PS4, open the Web Browser and type one of:"      -ForegroundColor Green
Write-Host "      $landing"                                           -ForegroundColor Yellow
Write-Host "      $root"                                              -ForegroundColor Yellow
Write-Host "--------------------------------------------------------" -ForegroundColor DarkCyan
Write-Host "  Press Ctrl+C in this window to stop the server."        -ForegroundColor DarkGray
Write-Host "========================================================" -ForegroundColor DarkCyan
Write-Host ""

# --- launch python http.server --------------------------------------------
# Bind to the LAN IP so the PS4 can reach us, unless -BindAll.
$bind = if ($BindAll) { '0.0.0.0' } else { $lan.ip }

# python -m http.server <port> --bind <ip> --directory <dir>
& $python -m http.server $Port --bind $bind --directory "$ScriptRoot"
