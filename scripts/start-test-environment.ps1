param([switch]$SkipBuild, [switch]$FlutterWeb, [ValidateRange(1,65535)][int]$WebsitePort = 3004)
$ErrorActionPreference = 'Stop'
$workspaceRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $workspaceRoot 'backend'
if (-not (Test-Path (Join-Path $backendRoot '.env.test'))) { throw 'Missing backend/.env.test.' }
$testingRoot = Join-Path $workspaceRoot '.runtime\testing'
New-Item -ItemType Directory -Force -Path $testingRoot | Out-Null
$server = $null
try {
    $lock = [IO.File]::Open((Join-Path $testingRoot 'startup.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
} catch [IO.IOException] {
    throw 'Could not lock test startup. Check for another test launcher in progress.'
}
try {
    if (Get-NetTCPConnection -State Listen -LocalPort 3003 -ErrorAction SilentlyContinue) { throw 'Port 3003 occupied; existing process left running.' }
    if (-not $FlutterWeb) {
        if ($WebsitePort -in @(3003,8002)) { throw 'WebsitePort must differ from ports 3003 and 8002.' }
        if (Get-NetTCPConnection -State Listen -LocalPort $WebsitePort -ErrorAction SilentlyContinue) {
            throw "Next port $WebsitePort occupied; existing process left running."
        }
    }
    $aiHealth = $null
    if (Get-NetTCPConnection -State Listen -LocalPort 8002 -ErrorAction SilentlyContinue) {
        try { $aiHealth = Invoke-RestMethod 'http://127.0.0.1:8002/health' -TimeoutSec 3 } catch {}
        if (-not $aiHealth.ready) { throw 'AI port 8002 occupied.' }
    }
    $node = (Get-Command node).Source
    & $node (Join-Path $backendRoot 'scripts/test-atlas-target.cjs')
    if ($LASTEXITCODE -eq 2) { throw 'Atlas preflight failed during DNS SRV resolution. Disable WARP/VPN or change DNS (TEST_DNS_SERVERS).' }
    if ($LASTEXITCODE -ne 0) { throw 'Atlas preflight failed. See the message above.' }
    if (-not $SkipBuild) {
        Push-Location $workspaceRoot
        try {
            & flutter.bat build web --release --no-wasm-dry-run --no-web-resources-cdn --dart-define=API_BASE_URL=/api/v1 --dart-define=AI_SERVICE_URL=/sign-ai
            if ($LASTEXITCODE) { throw 'Web build failed.' }
            if (-not $FlutterWeb) {
                & npm.cmd run build
                if ($LASTEXITCODE) { throw 'Next build failed.' }
            }
        } finally { Pop-Location }
        Push-Location $backendRoot
        try { & npm.cmd run build; if ($LASTEXITCODE) { throw 'Backend build failed.' } }
        finally { Pop-Location }
    }
    if (-not $FlutterWeb -and -not (Test-Path -LiteralPath (Join-Path $workspaceRoot 'apps/website/.next/BUILD_ID') -PathType Leaf)) {
        throw 'Next production build is missing. Run without -SkipBuild.'
    }
    if (-not $aiHealth.ready) {
        $aiScript = Join-Path $PSScriptRoot 'start-ai-service.ps1'
        Start-Process powershell.exe -WindowStyle Hidden -WorkingDirectory $workspaceRoot `
            -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',"`"$aiScript`"",'-Port','8002') `
            -RedirectStandardOutput (Join-Path $testingRoot 'ai.log') -RedirectStandardError (Join-Path $testingRoot 'ai.error.log')
    }
    $launcher = Join-Path $backendRoot 'scripts\start-test-server.cjs'
    $websiteFlag = if ($FlutterWeb) { '--flutter-web' } else { "--website-port=$WebsitePort" }
    $server = Start-Process $node -WindowStyle Hidden -PassThru -WorkingDirectory $backendRoot `
        -ArgumentList @("`"$launcher`"", $websiteFlag) `
        -RedirectStandardOutput (Join-Path $testingRoot 'backend.log') -RedirectStandardError (Join-Path $testingRoot 'backend.error.log')
    Write-Host 'Test backend launched: port 3003; AI port 8002; logs .runtime/testing'
    foreach ($endpoint in @('http://127.0.0.1:3003/health/ready','http://127.0.0.1:8002/health')) {
        $deadline = (Get-Date).AddSeconds(180)
        $ready = $false
        do {
            if ($server.HasExited) { throw 'Test backend exited. See .runtime/testing/backend.error.log.' }
            try {
                $health = Invoke-RestMethod $endpoint -TimeoutSec 3
                if ($endpoint.Contains(':3003/')) {
                    $ready = $health.success -and $health.data.database.connected -and $health.data.database.name -eq 'signvoice_test'
                } else { $ready = $health.ready }
            } catch {}
            if (-not $ready) { Start-Sleep -Milliseconds 750 }
        } while (-not $ready -and (Get-Date) -lt $deadline)
        if (-not $ready) { throw "Testing service not ready: $endpoint. See .runtime/testing logs." }
        Write-Host "Ready: $endpoint"
    }

    $stateFile = Join-Path $testingRoot 'state.json'
    $stateTemp = "$stateFile.tmp"
    $activeWebsitePort = if ($FlutterWeb) { $null } else { $WebsitePort }
    try {
        @{ backendPid=$server.Id; backendStartedUtc=$server.StartTime.ToUniversalTime().ToString('o');
            mongoPort=$null; mongo='atlas'; port=3003; aiPort=8002; database='signvoice_test';
            websitePort=$activeWebsitePort } |
            ConvertTo-Json | Set-Content -LiteralPath $stateTemp
        if ([IO.File]::Exists($stateFile)) { [IO.File]::Replace($stateTemp, $stateFile, [NullString]::Value) }
        else { [IO.File]::Move($stateTemp, $stateFile) }
    } finally {
        if (Test-Path -LiteralPath $stateTemp) { Remove-Item -LiteralPath $stateTemp -ErrorAction SilentlyContinue }
    }
    if ($FlutterWeb) { Write-Host 'Web sign-in: http://localhost:3003/#/home' }
    else { Write-Host 'Web sign-in: http://localhost:3003/dang-nhap' }
} catch {
    if ($server -and -not $server.HasExited) { & taskkill.exe /PID $server.Id /T /F | Out-Null }
    throw
} finally {
    $lock.Dispose()
}
