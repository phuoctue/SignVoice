param(
    [ValidateRange(1,65535)][int]$Port = 3001,
    [ValidateRange(1,65535)][int]$AiPort = 8001,
    [string]$PublicOrigin = '',
    [string]$TrustProxy = '',
    [switch]$SkipBuild,
    [switch]$NoTunnel,
    [switch]$SkipAi,
    [ValidateRange(0,65535)][int]$WebsitePort = 0,
    [string]$LocalConfigFile = '',
    [switch]$Seed,
    [switch]$RefreshSeed,
    [switch]$FlutterWeb
)
$ErrorActionPreference = 'Stop'
$explicitWebsitePort = $PSBoundParameters.ContainsKey('WebsitePort')
$configureNextProxy = -not $NoTunnel -or $explicitWebsitePort
if ($FlutterWeb -and ($NoTunnel -or $explicitWebsitePort)) { throw 'Use -FlutterWeb only in Public mode and without -WebsitePort.' }
if (-not $NoTunnel -and -not $FlutterWeb -and -not $explicitWebsitePort) { $WebsitePort = 3005 }
if (-not $NoTunnel -and $explicitWebsitePort -and $WebsitePort -in @(3002,3003,3004,8001,8002)) {
    throw "WebsitePort $WebsitePort is reserved for Local/Test services. Choose a different port for Public Next."
}
if (-not $NoTunnel -and [string]::IsNullOrWhiteSpace($TrustProxy)) {
    throw 'Public mode requires -TrustProxy for a verified proxy chain. Verify Conveyor X-Forwarded-For behavior first; never use true.'
}
if (-not $NoTunnel) {
    $TrustProxy = $TrustProxy.Trim()
    $validProxy = $TrustProxy -cmatch '^[1-9]\d*$' -and $TrustProxy.Length -le 2 -and [int]$TrustProxy -le 16
    if (-not $validProxy) {
        $validProxy = $true
        foreach ($entry in $TrustProxy.Split(',')) {
            $part = $entry.Trim()
            if (@('loopback','linklocal','uniquelocal') -ccontains $part) { continue }
            $segments = $part.Split('/')
            $proxyAddress = $null
            # .NET accepts shorthand numeric addresses (e.g. 99 = 0.0.0.99);
            # reject those so numeric hop counts cannot become proxy IPs.
            $explicitIp = $segments[0].Contains(':') -or $segments[0] -cmatch '^\d{1,3}(\.\d{1,3}){3}$'
            if (-not $explicitIp -or $segments.Length -gt 2 -or -not [Net.IPAddress]::TryParse($segments[0], [ref]$proxyAddress)) {
                $validProxy = $false; break
            }
            if ($segments.Length -eq 2) {
                $maxBits = if ($proxyAddress.AddressFamily -eq [Net.Sockets.AddressFamily]::InterNetwork) { 32 } else { 128 }
                if ($segments[1] -notmatch '^\d{1,3}$' -or [int]$segments[1] -lt 1 -or [int]$segments[1] -gt $maxBits) {
                    $validProxy = $false; break
                }
            }
        }
    }
    if (-not $validProxy) { throw 'Public mode requires a valid trusted proxy chain (1..16 or proxy IP/subnets); false/true are unsafe for this tunnel.' }
}
if ($Port -eq $AiPort) { throw 'Public and AI service ports must be different.' }
if ($WebsitePort -and $WebsitePort -in @($Port,$AiPort)) {
    throw 'WebsitePort must differ from the Express and AI ports.'
}
if ($LocalConfigFile -and -not $NoTunnel) { throw 'LocalConfigFile requires local mode.' }
if ($Seed -and -not ($NoTunnel -and $configureNextProxy)) { throw 'Seed requires the SignVoice Local launcher.' }
if ($RefreshSeed -and -not $Seed) { throw 'RefreshSeed requires Seed in local development mode.' }
$workspaceRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $workspaceRoot 'backend'
$websiteRoot = Join-Path $workspaceRoot 'apps/website'
$websiteBuild = Join-Path $websiteRoot '.next/BUILD_ID'
$envFile = Join-Path $backendRoot $(if ($NoTunnel) { '.env' } else { '.env.production.local' })
if ($LocalConfigFile) {
    $envFile = if ([IO.Path]::IsPathRooted($LocalConfigFile)) { $LocalConfigFile }
        else { Join-Path $backendRoot $LocalConfigFile }
}
$aiPython = Join-Path $workspaceRoot 'ai_service\.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) {
    if ($LocalConfigFile) { throw 'Missing local configuration supplied via -LocalConfigFile.' }
    if ($NoTunnel) { throw 'Missing backend/.env. Copy backend/.env.example to backend/.env and configure it first.' }
    throw 'Missing backend/.env.production.local; production startup refused without fallback.'
}
. (Join-Path $PSScriptRoot 'local-website-process.ps1')
if ((-not $NoTunnel -or -not $SkipAi) -and -not (Test-Path -LiteralPath $aiPython)) {
    throw 'AI Python environment is missing. Install Python 3.11, then run: .\scripts\setup-ai-service.ps1 -Python (py -3.11 -c "import sys; print(sys.executable)")'
}
$runtimeRoot = Join-Path $workspaceRoot '.runtime'
$stateFile = Join-Path $runtimeRoot $(if ($NoTunnel) { 'local-server.json' } else { 'public-server.json' })
$settingsFile = Join-Path $runtimeRoot 'public-settings.json'
New-Item -ItemType Directory -Path $runtimeRoot -Force | Out-Null
$oldState = if (Test-Path -LiteralPath $stateFile) { Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json } else { $null }
if (-not $NoTunnel -and -not $PublicOrigin -and (Test-Path -LiteralPath $settingsFile)) {
    $PublicOrigin = (Get-Content -LiteralPath $settingsFile -Raw | ConvertFrom-Json).publicOrigin
}
if ($PublicOrigin) {
    $publicUri = [Uri]$PublicOrigin
    if (-not $publicUri.IsAbsoluteUri -or $publicUri.Scheme -ne 'https' -or
        $publicUri.AbsolutePath -ne '/' -or $publicUri.Query -or $publicUri.Fragment -or $publicUri.UserInfo) {
        throw 'PublicOrigin must be an HTTPS origin without a path.'
    }
    $PublicOrigin = $publicUri.GetLeftPart([UriPartial]::Authority)
}
if ($NoTunnel -and $PublicOrigin) { throw 'Local mode does not use PublicOrigin. Omit it when using -NoTunnel.' }
function Process-Record([int]$ProcessId) {
    $process = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
    if ($process) { return @{ processId=$ProcessId; startedUtc=$process.StartTime.ToUniversalTime().ToString('o') } }
    return $null
}
function Record-Alive($Record) {
    if (-not $Record) { return $false }
    $process = Get-Process -Id $Record.processId -ErrorAction SilentlyContinue
    return $process -and ($process.StartTime.ToUniversalTime().Ticks -eq ([datetime]$Record.startedUtc).ToUniversalTime().Ticks)
}
function Get-RedactedLogTail([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return }
    $lines = Get-Content -LiteralPath $Path -Encoding UTF8 -Tail 15 -ErrorAction SilentlyContinue
    $lines -replace '[\x00-\x08\x0b-\x1f\x7f]', '' `
        -replace '\b[a-z][a-z\d+.-]*://[^\s<>"'']+', '[redacted URI]' `
        -replace '^.*\b(?:authorization|cookie|[\w-]*(?:password|secret|token|credential|api[-_]?key|private[-_]?key)[\w-]*)["'']?\s*[:=].*$', '[redacted credential]' `
        -replace '\b(?:Bearer|Basic)\s+\S+|\b[^\s:]+:[^\s]+@[^\s]+|\beyJ[\w.-]+|[a-z\d+/_-]{32,}={0,2}', '[redacted credential]'
}
function Wait-Health([string]$Uri, [int]$Seconds, [int]$WatchProcessId=0, [string]$ErrorLog='') {
    $deadline = (Get-Date).AddSeconds($Seconds)
    do {
        if ($WatchProcessId -and -not (Get-Process -Id $WatchProcessId -ErrorAction SilentlyContinue)) {
            if ($ErrorLog) {
                $tail = @(Get-RedactedLogTail $ErrorLog)
                if ($tail.Count) {
                    throw "Backend process $WatchProcessId exited. Last lines of .runtime/public-server.error.log:`n$($tail -join "`n")"
                }
            }
            throw "Process $WatchProcessId exited. Check logs in .runtime."
        }
        try { return Invoke-RestMethod -Uri $Uri -TimeoutSec 3 } catch { Start-Sleep -Milliseconds 700 }
    } while ((Get-Date) -lt $deadline)
    throw "Not ready: $Uri. Check .runtime logs."
}
function Set-LaunchEnvironment {
    $env:PORT = "$Port"
    $env:NODE_ENV = if ($NoTunnel) { 'development' } else { 'production' }
    $env:SIGNVOICE_ENV_FILE = $envFile
    if ($NoTunnel) { $env:SIGNVOICE_LOCAL_ATLAS = if ($localConfig.atlas) { 'true' } else { 'false' } }
    $env:TRUST_PROXY = if ($NoTunnel) { 'false' } else { $TrustProxy }
    $env:SERVE_WEB = 'true'
    $env:PUBLIC_ORIGIN = $PublicOrigin; $env:LOG_LEVEL = 'info'
    # OAuth and refresh cookies must use this launch's origin, not a stale localhost/tunnel in .env.
    $env:WEB_ORIGIN = $PublicOrigin; $env:CORS_ALLOWED_ORIGINS = $PublicOrigin
    $env:OAUTH_BACKEND_ORIGIN = $PublicOrigin; $env:OAUTH_FRONTEND_ORIGIN = $PublicOrigin
    $env:GOOGLE_CALLBACK_URL = "$PublicOrigin/api/v1/auth/oauth/google/callback"
    $env:FACEBOOK_CALLBACK_URL = "$PublicOrigin/api/v1/auth/oauth/facebook/callback"
    $env:PASSWORD_RESET_ORIGIN = $PublicOrigin
    $env:AI_PUBLIC_PROXY = if ($SkipAi) { 'false' } else { 'true' }
    $env:AI_PROXY_TARGET = "http://127.0.0.1:$AiPort"
    if ($configureNextProxy) {
        $env:NEXT_PROXY_ENABLED = if ($WebsitePort) { 'true' } else { 'false' }
        $env:NEXT_PROXY_ORIGIN = if ($WebsitePort) { "http://127.0.0.1:$WebsitePort" } else { '' }
    }
}
function Invoke-WithPublicWebsiteEnvironment([string]$CanonicalOrigin, [scriptblock]$Action) {
    $envJson = & $nodeExecutable (Join-Path $backendRoot 'scripts/test-website.cjs') $Port $CanonicalOrigin
    if ($LASTEXITCODE -or -not $envJson) { throw 'Could not prepare the public Next environment.' }
    $websiteEnv = $envJson | ConvertFrom-Json
    $inherited = [Environment]::GetEnvironmentVariables('Process')
    try {
        foreach ($key in $inherited.Keys) { [Environment]::SetEnvironmentVariable($key, $null, 'Process') }
        foreach ($setting in $websiteEnv.PSObject.Properties) {
            [Environment]::SetEnvironmentVariable($setting.Name, $setting.Value, 'Process')
        }
        & $Action
    } finally {
        foreach ($setting in $websiteEnv.PSObject.Properties) { [Environment]::SetEnvironmentVariable($setting.Name, $null, 'Process') }
        foreach ($key in $inherited.Keys) { [Environment]::SetEnvironmentVariable($key, $inherited[$key], 'Process') }
    }
}
$serverProcess = $null; $newAiWrapper = $null; $newTunnel = $null; $newTunnelWrapper = $null
$managedAi = $null; $managedAiWrapper = $null; $managedTunnel = $null; $managedTunnelWrapper = $null
$managedWebsite = $null
$savedEnvironment = @{}
foreach ($key in @('PORT','NODE_ENV','SIGNVOICE_ENV_FILE','SERVE_WEB','PUBLIC_ORIGIN','AI_PUBLIC_PROXY','AI_PROXY_TARGET','LOG_LEVEL',
    'WEB_ORIGIN','CORS_ALLOWED_ORIGINS','OAUTH_BACKEND_ORIGIN','OAUTH_FRONTEND_ORIGIN',
    'GOOGLE_CALLBACK_URL','FACEBOOK_CALLBACK_URL','PASSWORD_RESET_ORIGIN','TRUST_PROXY',
    'NEXT_PROXY_ENABLED','NEXT_PROXY_ORIGIN','API_INTERNAL_ORIGIN','WEBSITE_CANONICAL_ORIGIN','MONGODB_URI',
    'SIGNVOICE_LOCAL_ATLAS',
    'SESSION_CHAIN_MODE','SESSION_CHAIN_CONTROL_DB','SESSION_CHAIN_CONTROL_COLLECTION')) {
    $savedEnvironment[$key] = [Environment]::GetEnvironmentVariable($key,'Process')
}
Push-Location $workspaceRoot
try {
    $nodeExecutable = (Get-Command node -CommandType Application | Select-Object -First 1).Source
    if (-not $nodeExecutable) { throw 'Node executable could not be resolved.' }
    if (-not $NoTunnel -and $WebsitePort -and $SkipBuild -and -not (Test-Path -LiteralPath $websiteBuild -PathType Leaf)) {
        throw 'Next production build is missing. Run without -SkipBuild.'
    }
    if (-not $NoTunnel -and $WebsitePort -and
        [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains $WebsitePort) {
        $previousWebsite = Get-WebsiteProcess $oldState.managedWebsite.process $websiteCliPattern
        $websiteListeners = Get-NetTCPConnection -State Listen -LocalPort $WebsitePort -ErrorAction SilentlyContinue
        if (-not $previousWebsite -or $oldState.managedWebsite.port -ne $WebsitePort -or -not $websiteListeners -or
            ($websiteListeners | Where-Object { $_.OwningProcess -ne $previousWebsite.Id -or $_.LocalAddress -ne '127.0.0.1' })) {
            throw "Next.js port $WebsitePort is used by another process; it was not stopped."
        }
    }
    $listener = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue
    if ($NoTunnel) {
        if ($listener -and (-not $oldState -or -not (Record-Alive $oldState) -or
            -not ($listener | Where-Object OwningProcess -eq $oldState.processId))) {
            throw "Port $Port is used by another process; it was not stopped."
        }
        if ($WebsitePort -and $WebsitePort -ne $oldState.managedWebsite.port -and
            [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains $WebsitePort) {
            throw "Next.js port $WebsitePort is used by another process; it was not stopped."
        }
    } elseif ($listener) {
        $current = if ($oldState) { Get-CimInstance Win32_Process -Filter "ProcessId = $($oldState.processId)" -ErrorAction SilentlyContinue } else { $null }
        if (-not $current -or -not (Record-Alive $oldState) -or $current.Name -ne 'node.exe' -or $current.CommandLine -notmatch 'dist/server\.js' -or
            -not ($listener | Where-Object OwningProcess -eq $oldState.processId)) {
            throw "Port $Port is used by another process; it was not stopped."
        }
        Write-Host 'Restarting managed public server; existing AI/tunnel will be reused.'
        Stop-Process -Id $oldState.processId
        Start-Sleep -Milliseconds 500
    }
    if (-not $SkipBuild) {
        Push-Location $backendRoot
        try {
            if (-not (Test-Path -LiteralPath 'node_modules/.bin/tsc.cmd')) {
                Write-Host 'Installing backend dependencies (including TypeScript)...'
                & npm.cmd ci --include=dev
                if ($LASTEXITCODE) { throw 'Backend dependency installation failed.' }
            }
            & npm.cmd run build
            if ($LASTEXITCODE) { throw 'Backend build failed.' }
        } finally { Pop-Location }
    }
    if ($NoTunnel) {
        if (-not (Test-Path -LiteralPath (Join-Path $backendRoot 'dist/config/local-mongo.js') -PathType Leaf)) {
            throw 'The backend build is missing or outdated. Run without -SkipBuild.'
        }
        # The managed MongoDB launcher reads its URI from the selected file.
        if ($configureNextProxy) { [Environment]::SetEnvironmentVariable('MONGODB_URI', $null, 'Process') }
        $mongoFlags = @()
        if ($configureNextProxy) { $mongoFlags += '--allow-atlas' }
        $preflight = & $nodeExecutable (Join-Path $backendRoot 'scripts/local-launch-env.cjs') $envFile @mongoFlags
        if ($LASTEXITCODE) { throw 'Không thể kiểm tra cấu hình Local.' }
        $localConfig = $preflight | ConvertFrom-Json
        switch ($localConfig.error) {
            'unreadable' { throw 'Không thể đọc tệp cấu hình Local đã chọn.' }
            'production' { throw 'Không thể chạy Local khi NODE_ENV=production.' }
            'mongo' { throw 'MONGODB_URI phải là URI MongoDB loopback hoặc Atlas SRV hợp lệ, không dùng proxy.' }
        }
        if ($localConfig.missing) { throw "Thiếu cấu hình Local: $($localConfig.missing -join ', ')." }
        if ($localConfig.atlas -and $Seed) { throw 'Các tùy chọn -Seed và -RefreshSeed yêu cầu URI MongoDB trỏ đến loopback.' }
        if ($oldState) { & (Join-Path $PSScriptRoot 'stop-public-server.ps1') -Local -KeepServices }
    }
    if (-not $NoTunnel) { Stop-Website $oldState.managedWebsite }
    if ($WebsitePort) {
        if ([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains $WebsitePort) {
            throw "Next.js port $WebsitePort is used by another process; it was not stopped."
        }
        $loopbackOrigin = "http://127.0.0.1:$Port"
        if ($NoTunnel) {
            $PublicOrigin = $loopbackOrigin
            $env:API_INTERNAL_ORIGIN = $loopbackOrigin
            $env:WEBSITE_CANONICAL_ORIGIN = $loopbackOrigin
        }
        if (-not $SkipBuild) {
            $buildWebsite = {
                if (-not (Test-Path -LiteralPath 'node_modules/.bin/next.cmd')) {
                    & npm.cmd ci --include=dev
                    if ($LASTEXITCODE) { throw 'Website dependency installation failed.' }
                }
                $env:NODE_ENV = 'production'
                & npm.cmd run build
                if ($LASTEXITCODE) { throw 'Website build failed.' }
            }
            if ($NoTunnel) {
                & $buildWebsite
            } else {
                $buildOrigin = if ($PublicOrigin) { $PublicOrigin } else { $loopbackOrigin }
                Invoke-WithPublicWebsiteEnvironment $buildOrigin $buildWebsite
            }
        } elseif ($NoTunnel -and -not (Test-Path -LiteralPath 'packages/api-client/dist/index.js')) {
            throw 'Website workspace outputs are missing. Run without -SkipBuild.'
        }
        if (-not $NoTunnel -and -not $SkipBuild -and -not (Test-Path -LiteralPath $websiteBuild -PathType Leaf)) {
            throw 'Next production build is missing. Run without -SkipBuild.'
        }
    }
    if (-not $SkipBuild) {
        Write-Host 'Building Flutter web (release) with same-origin AI...'
        & flutter build web --release --dart-define=API_BASE_URL=/api/v1 --dart-define=AI_SERVICE_URL=/sign-ai --no-web-resources-cdn
        if ($LASTEXITCODE) { throw 'Flutter web build failed.' }
    }
    if ($NoTunnel -and $configureNextProxy -and -not $localConfig.atlas) {
        & (Join-Path $PSScriptRoot 'start-local-mongo.ps1') -ConfigFile $envFile -Seed:$Seed -RefreshSeed:$RefreshSeed
        Set-LaunchEnvironment
        Push-Location $backendRoot
        try {
            & $nodeExecutable -e "const {env,validateEnv}=require('./dist/config/env.js'); validateEnv(); require('./dist/config/local-mongo.js').checkLocalReplicaSet(env.MONGODB_URI).catch(error=>{console.error(error.message);process.exitCode=1})"
            if ($LASTEXITCODE) { throw 'Local startup configuration or database readiness check failed.' }
        } finally { Pop-Location }
    }
    if (-not $SkipAi) {
    $selectedOutput = & $aiPython -m ai_service.model_selection resolve
    if ($LASTEXITCODE) { throw 'Selected AI model is not valid.' }
    $selected = $selectedOutput | ConvertFrom-Json
    $aiHealth = $null
    try { $aiHealth = Invoke-RestMethod -Uri "http://127.0.0.1:$AiPort/health" -TimeoutSec 5 } catch { }
    if (-not $aiHealth) {
        if (Get-NetTCPConnection -State Listen -LocalPort $AiPort -ErrorAction SilentlyContinue) {
            throw "Port $AiPort is occupied but AI is not ready; it was not stopped."
        }
        Write-Host 'Starting separate AI service; waiting for model initialization...'
        $aiScript = Join-Path $PSScriptRoot 'start-ai-service.ps1'
        $newAiWrapper = Start-Process powershell.exe -WindowStyle Hidden -PassThru -WorkingDirectory $workspaceRoot `
            -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',"`"$aiScript`"",'-Port',"$AiPort") `
            -RedirectStandardOutput (Join-Path $runtimeRoot 'public-ai.log') `
            -RedirectStandardError (Join-Path $runtimeRoot 'public-ai.error.log')
        $aiHealth = Wait-Health "http://127.0.0.1:$AiPort/health" 150 $newAiWrapper.Id
        # Track the process we launched: Windows CIM may omit a healthy listening socket.
        # A venv Python launcher can start the actual interpreter as a second child.
        $aiLauncher = Get-CimInstance Win32_Process -Filter "ParentProcessId = $($newAiWrapper.Id)" |
            Where-Object { $_.Name -eq 'python.exe' -and $_.CommandLine -match 'uvicorn.*ai_service.server' } |
            Select-Object -First 1
        if (-not $aiLauncher) { throw 'AI launcher exited after startup. Check .runtime/public-ai logs.' }
        $aiWorker = Get-CimInstance Win32_Process -Filter "ParentProcessId = $($aiLauncher.ProcessId)" |
            Where-Object { $_.Name -eq 'python.exe' -and $_.CommandLine -match 'uvicorn.*ai_service.server' } |
            Select-Object -First 1
        $managedAi = Process-Record $(if ($aiWorker) { $aiWorker.ProcessId } else { $aiLauncher.ProcessId })
        $managedAiWrapper = Process-Record $newAiWrapper.Id
    } elseif (Record-Alive $oldState.managedAi) {
        $managedAi = $oldState.managedAi; $managedAiWrapper = $oldState.managedAiWrapper
    }
    if (-not $aiHealth.ready -or $aiHealth.model_manifest_sha256 -ne $selected.manifest_sha256 -or
        $aiHealth.runtime_sha256 -ne (Get-FileHash -LiteralPath 'ai_service/model_runtime.py' -Algorithm SHA256).Hash.ToLowerInvariant() -or
        $aiHealth.camera_adapter_sha256 -ne (Get-FileHash -LiteralPath 'ai_service/engine.py' -Algorithm SHA256).Hash.ToLowerInvariant()) {
        throw 'AI is running a different model/code. Stop that AI service explicitly, then run this command again.'
    }
    Write-Host "AI ready: $($aiHealth.word_classes) words; keeping the selected model."
    } else {
        Write-Host 'Starting UI/API preview without starting the AI service.'
    }
    if (-not $NoTunnel) {
        $conveyor = Join-Path $workspaceRoot '.tools\conveyor\conveyorcli.exe'
        if (-not (Test-Path -LiteralPath $conveyor)) { throw 'Conveyor CLI is missing.' }
        $tunnelPattern = '(?:-p|--ports)\s+' + [regex]::Escape("${Port}i") + '(?:\s|$)'
        $existingTunnel = Get-CimInstance Win32_Process -Filter "Name = 'conveyorcli.exe'" |
            Where-Object { $_.CommandLine -match $tunnelPattern } | Select-Object -First 1
        if ($existingTunnel) {
            if (-not $PublicOrigin) { throw 'An external Conveyor tunnel is running. Supply -PublicOrigin once so it can be reused.' }
            if (Record-Alive $oldState.managedTunnel) {
                $managedTunnel = $oldState.managedTunnel; $managedTunnelWrapper = $oldState.managedTunnelWrapper
            }
            Write-Host 'Reusing existing Conveyor tunnel.'
        } else {
            Write-Host 'Starting Conveyor tunnel...'
            & $aiPython -c "import importlib.util; raise SystemExit(0 if importlib.util.find_spec('winpty') else 1)"
            if ($LASTEXITCODE) {
                Write-Host 'Installing Windows PTY helper for Conveyor...'
                & $aiPython -m pip install -r (Join-Path $PSScriptRoot 'requirements-public.txt') --disable-pip-version-check
                if ($LASTEXITCODE) { throw 'Could not install Conveyor PTY helper.' }
            }
            $tunnelLog = Join-Path $runtimeRoot 'conveyor.log'
            $tunnelState = Join-Path $runtimeRoot 'conveyor-state.json'
            $tunnelSession = [guid]::NewGuid().ToString('N')
            @{ phase='starting'; session_id=$tunnelSession } | ConvertTo-Json | Set-Content -LiteralPath $tunnelState -Encoding UTF8
            $tunnelScript = Join-Path $PSScriptRoot 'conveyor-tunnel.py'
            $newTunnelWrapper = Start-Process -FilePath $aiPython -WindowStyle Hidden -PassThru -WorkingDirectory $workspaceRoot `
                -ArgumentList @("`"$tunnelScript`"",'--executable',"`"$conveyor`"",'--port',"$Port",'--state',"`"$tunnelState`"",'--log',"`"$tunnelLog`"",'--session-id',$tunnelSession) `
                -RedirectStandardOutput (Join-Path $runtimeRoot 'conveyor-wrapper.log') `
                -RedirectStandardError (Join-Path $runtimeRoot 'conveyor.error.log')
            $tunnelDeadline = (Get-Date).AddSeconds(60); $issuedOrigin = $null
            do {
                $newTunnelWrapper.Refresh()
                if ($newTunnelWrapper.HasExited) { throw 'Conveyor exited. Check .runtime/conveyor.log and conveyor.error.log.' }
                $status = Get-Content -LiteralPath $tunnelState -Raw | ConvertFrom-Json
                if ($status.session_id -eq $tunnelSession -and $status.phase -in @('error','exited','expired')) { throw 'Conveyor stopped or its session expired. Check .runtime/conveyor.log; use config -s once if sign-in is required.' }
                if ($status.session_id -eq $tunnelSession -and $status.phase -eq 'ready') {
                    $issuedOrigin = $status.origin
                    $newTunnel = Get-Process -Id $status.process_id
                    break
                }
                Start-Sleep -Milliseconds 700
            } while ((Get-Date) -lt $tunnelDeadline)
            if (-not $issuedOrigin) { throw 'No Conveyor URL received. Check .runtime/conveyor logs and Conveyor sign-in.' }
            $PublicOrigin = $issuedOrigin
            $managedTunnel = Process-Record $newTunnel.Id
            $managedTunnelWrapper = Process-Record $newTunnelWrapper.Id
        }
    }
    if (-not $PublicOrigin) { $PublicOrigin = "http://localhost:$Port" }
    if ($WebsitePort) {
        $nextMode = if ($NoTunnel -and -not (Test-Path -LiteralPath $websiteBuild -PathType Leaf)) { 'dev' } else { 'start' }
        $websiteLog = if ($NoTunnel) { 'local-website' } else { 'public-website' }
        $startWebsite = {
            $nextCli = & $nodeExecutable -p "require.resolve('next/dist/bin/next')"
            if ($LASTEXITCODE) { throw 'Next.js dependencies are missing. Run without -SkipBuild.' }
            Start-Process -FilePath $nodeExecutable -WindowStyle Hidden -PassThru -WorkingDirectory $websiteRoot `
                -ArgumentList @("`"$nextCli`"",$nextMode,'--hostname','127.0.0.1','--port',"$WebsitePort") `
                -RedirectStandardOutput (Join-Path $runtimeRoot "$websiteLog.log") `
                -RedirectStandardError (Join-Path $runtimeRoot "$websiteLog.error.log")
        }
        $websiteProcess = if ($NoTunnel) {
            $env:NODE_ENV = if ($nextMode -eq 'start') { 'production' } else { 'development' }
            & $startWebsite
        } else { Invoke-WithPublicWebsiteEnvironment $PublicOrigin $startWebsite }
        $managedWebsite = @{ process = (Process-Record $websiteProcess.Id); port = $WebsitePort; dev = $nextMode -eq 'dev' }
        $nextHealth = Wait-Health "http://127.0.0.1:$WebsitePort/health" 120 $websiteProcess.Id
        if ($nextHealth.status -ne 'ok') { throw "Next.js is not ready. Check .runtime/$websiteLog logs." }
        if ($managedWebsite.dev) {
            $worker = Get-WebsiteWorkers $websiteProcess | Select-Object -First 1
            if (-not $worker) { throw 'Could not identify the Next.js dev worker.' }
            $managedWebsite.worker = Process-Record $worker.Id
        }
        $websiteListenerId = if ($managedWebsite.dev) { $managedWebsite.worker.processId } else { $websiteProcess.Id }
        if (-not (Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -LocalPort $WebsitePort -ErrorAction SilentlyContinue |
                Where-Object OwningProcess -eq $websiteListenerId)) {
            throw 'The Next.js loopback listener does not match the process just started.'
        }
    }
    Set-LaunchEnvironment
    if ($NoTunnel) {
        foreach ($setting in $localConfig.defaults.PSObject.Properties) {
            [Environment]::SetEnvironmentVariable($setting.Name, $setting.Value, 'Process')
        }
    }
    Push-Location $backendRoot
    try {
        & $nodeExecutable -e "require('./dist/config/env.js').validateEnv()"
        if ($LASTEXITCODE) { throw 'Backend configuration validation failed; server was not started.' }
    } finally { Pop-Location }
    $serverErrorLog = Join-Path $runtimeRoot 'public-server.error.log'
    $serverProcess = Start-Process -FilePath $nodeExecutable -ArgumentList 'dist/server.js' `
        -WorkingDirectory $backendRoot -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $runtimeRoot 'public-server.log') `
        -RedirectStandardError $serverErrorLog
    # Allow a cold start on a busy machine; readiness still returns immediately when available.
    Write-Host 'Waiting up to 120 seconds for backend/database readiness...'
    $health = Wait-Health "http://127.0.0.1:$Port/health/ready" 120 $serverProcess.Id $serverErrorLog
    if (-not $health.success) { throw 'Backend/database is not ready.' }
    if (-not $SkipAi) {
        $proxyHealth = Wait-Health "http://127.0.0.1:$Port/sign-ai/health" 10 $serverProcess.Id $serverErrorLog
        if (-not $proxyHealth.ready) { throw 'Public AI proxy is not ready.' }
    }
    $nodeRecord = Process-Record $serverProcess.Id
    $newState = @{ processId=$serverProcess.Id; startedUtc=$nodeRecord.startedUtc; port=$Port; publicOrigin=$PublicOrigin;
        aiPort=$AiPort; managedAi=$managedAi; managedAiWrapper=$managedAiWrapper; managedTunnel=$managedTunnel; managedTunnelWrapper=$managedTunnelWrapper;
        managedWebsite=$managedWebsite }
    $newState | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $stateFile -Encoding UTF8
    if (-not $NoTunnel -and $PublicOrigin.StartsWith('https://')) {
        @{publicOrigin=$PublicOrigin} | ConvertTo-Json | Set-Content -LiteralPath $settingsFile -Encoding UTF8
    }
    Write-Host "SignVoice UI + API: $PublicOrigin"
    if ($WebsitePort) {
        Write-Host "Public dictionary: $PublicOrigin/tu-dien"
        Write-Host "Sign-in and guest entry: $PublicOrigin/dang-nhap"
        Write-Host "Next.js loopback: http://127.0.0.1:$WebsitePort"
    }
    if (-not $SkipAi) { Write-Host "AI health: $PublicOrigin/sign-ai/health" }
    if ($NoTunnel) { Write-Host 'Stop with: .\scripts\stop-public-server.ps1 -Local' }
    else { Write-Host 'Stop with: .\scripts\stop-public-server.ps1' }
} catch {
    if ($serverProcess -and -not $serverProcess.HasExited) { Stop-Process -Id $serverProcess.Id -ErrorAction SilentlyContinue }
    if ($managedWebsite) {
        try { Stop-Website $managedWebsite } catch { Write-Warning $_.Exception.Message }
    }
    if ($newTunnel -and -not $newTunnel.HasExited) { Stop-Process -Id $newTunnel.Id -ErrorAction SilentlyContinue }
    if ($newTunnelWrapper) { Stop-Process -Id $newTunnelWrapper.Id -ErrorAction SilentlyContinue }
    if ($newAiWrapper) {
        if (Record-Alive $managedAi) { Stop-Process -Id $managedAi.processId -ErrorAction SilentlyContinue }
        Get-CimInstance Win32_Process -Filter "ParentProcessId = $($newAiWrapper.Id)" -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -eq 'python.exe' -and $_.CommandLine -match 'uvicorn.*ai_service.server' } |
            ForEach-Object { Stop-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }
        Stop-Process -Id $newAiWrapper.Id -ErrorAction SilentlyContinue
    }
    throw
} finally {
    foreach ($key in $savedEnvironment.Keys) { [Environment]::SetEnvironmentVariable($key,$savedEnvironment[$key],'Process') }
    Pop-Location
}
