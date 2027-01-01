param([switch]$SetupOnly)
$ErrorActionPreference = "Continue"

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)

$firewallRules = @{
    "LocalAI Studio frontend" = 5173
    "LocalAI Studio backend" = 3001
    "Ollama LAN" = 11434
}

function Ensure-FirewallRule([string]$Name, [int]$Port) {
    $rule = Get-NetFirewallRule -DisplayName $Name -ErrorAction SilentlyContinue
    if ($rule) {
        Enable-NetFirewallRule -DisplayName $Name -ErrorAction SilentlyContinue
        return
    }
    New-NetFirewallRule -DisplayName $Name -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Any -ErrorAction Stop | Out-Null
}

$missingRules = @($firewallRules.Keys | Where-Object {
    $rule = Get-NetFirewallRule -DisplayName $_ -ErrorAction SilentlyContinue
    -not $rule -or -not ($rule | Where-Object Enabled -eq "True")
})

if ($missingRules.Count -gt 0 -and -not $isAdmin) {
    $argument = "-NoProfile -ExecutionPolicy Bypass -File `"$PSScriptRoot\dev.ps1`" -SetupOnly"
    $elevated = Start-Process -FilePath "powershell.exe" -ArgumentList $argument -Verb RunAs -PassThru -Wait
    if ($elevated.ExitCode -ne 0) {
        Write-Warning "Automatic firewall setup was cancelled or failed. The app may be unreachable from phones."
    }
}

if ($isAdmin) {
    foreach ($name in $firewallRules.Keys) {
        try { Ensure-FirewallRule $name $firewallRules[$name] }
        catch { Write-Warning "Could not create firewall rule '$name': $($_.Exception.Message)" }
    }
}

if ($SetupOnly) { exit 0 }

function Get-LanIpv4 {
    return Get-NetIPAddress -AddressFamily IPv4 |
        Where-Object {
            $_.IPAddress -notlike "127.*" -and
            $_.IPAddress -notlike "169.254.*" -and
            $_.PrefixOrigin -ne "WellKnown"
        } |
        Sort-Object InterfaceMetric |
        Select-Object -First 1 -ExpandProperty IPAddress
}

$lanIp = Get-LanIpv4
if ($lanIp) {
    $mkcert = Get-Command mkcert -ErrorAction SilentlyContinue
    if (-not $mkcert) {
        $mkcert = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Filter mkcert.exe -Recurse -ErrorAction SilentlyContinue |
            Sort-Object FullName -Descending |
            Select-Object -First 1
    }

    if ($mkcert) {
        $mkcertExe = if ($mkcert.Source) { $mkcert.Source } else { $mkcert.FullName }
        & $mkcertExe -install 2>$null
        New-Item -ItemType Directory -Force -Path "$PSScriptRoot\..\frontend\certs" | Out-Null
        & $mkcertExe `
            -key-file "$PSScriptRoot\..\frontend\certs\localhost-key.pem" `
            -cert-file "$PSScriptRoot\..\frontend\certs\localhost.pem" `
            localhost 127.0.0.1 ::1 $lanIp
        Write-Host "LocalAI LAN address: https://$lanIp`:5173" -ForegroundColor Cyan
    } else {
        Write-Warning "mkcert was not found. Install it with 'winget install FiloSottile.mkcert' to enable trusted HTTPS."
        Write-Host "LocalAI LAN address: https://$lanIp`:5173 (browser may warn until mkcert is installed)" -ForegroundColor Yellow
    }
}

$ollama = Get-Command ollama.exe -ErrorAction SilentlyContinue
if ($ollama) {
    $env:OLLAMA_HOST = "0.0.0.0:11434"
    $env:OLLAMA_ORIGINS = "*"

    $ollamaProcesses = Get-CimInstance Win32_Process -Filter "Name = 'ollama.exe'" -ErrorAction SilentlyContinue
    foreach ($process in $ollamaProcesses) {
        Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue
    }

    Start-Process -FilePath $ollama.Source -ArgumentList "serve" -WindowStyle Hidden
    Start-Sleep -Seconds 2
    Write-Host "Ollama LAN binding enabled automatically." -ForegroundColor Green
} else {
    Write-Warning "Ollama executable was not found in PATH. The app will start, but local model requests will remain unavailable."
}

npm run dev:services
