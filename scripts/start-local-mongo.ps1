param([string]$ConfigFile = '.env', [switch]$Seed, [switch]$TestEnvironment, [switch]$Stop, [scriptblock]$OnReady, [switch]$RefreshSeed)
$ErrorActionPreference = 'Stop'
if ($RefreshSeed -and (-not $Seed -or $TestEnvironment -or $Stop)) { throw 'RefreshSeed requires Seed in local development mode.' }
$workspaceRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $workspaceRoot 'backend'
$runtimeRoot = Join-Path $workspaceRoot '.runtime'
$testMongoState = Join-Path $runtimeRoot 'testing/local-mongo.json'
$stateFile = if ($TestEnvironment) { $testMongoState } else { Join-Path $runtimeRoot 'local-mongo.json' }
$owner = if ($TestEnvironment) { 'test-environment' } else { 'local-launcher' }

function Get-MongoDataPath([int]$Port) {
    $directory = if ($Port -eq 27017) { 'mongo-local' } else { "mongo-local-$Port" }
    Join-Path $runtimeRoot $directory
}

function Get-MongoArguments([int]$Port) {
    $dbPath = Get-MongoDataPath $Port
    $logName = if ($Port -eq 27017) { 'local-mongo.log' } else { "local-mongo-$Port.log" }
    $logPath = Join-Path $runtimeRoot $logName
    "--bind_ip 127.0.0.1 --port $Port --replSet rs0 --dbpath `"$dbPath`" --logpath `"$logPath`" --logappend"
}

function Read-MongoState([string]$File) {
    if (Test-Path -LiteralPath $File -PathType Leaf) { Get-Content -LiteralPath $File -Raw | ConvertFrom-Json }
}

function Test-MongoUsedByTest([int]$Port) {
    $testServer = Read-MongoState (Join-Path $runtimeRoot 'testing/state.json')
    if (-not $testServer -or ($Port -and $testServer.mongoPort -and $testServer.mongoPort -ne $Port)) { return $false }
    $process = Get-Process -Id $testServer.backendPid -ErrorAction SilentlyContinue
    $started = $testServer.backendStartedUtc -as [datetime]
    return $process -and $started -and $process.StartTime.ToUniversalTime().Ticks -eq $started.ToUniversalTime().Ticks
}

function Get-ManagedMongo($Record) {
    if (-not $Record) { return }
    $processId = 0
    if (-not [int]::TryParse([string]$Record.processId, [ref]$processId) -or $processId -le 0) { return }
    $process = Get-Process -Id $processId -ErrorAction SilentlyContinue
    if (-not $process) { return }
    $started = $Record.startedUtc -as [datetime]
    $port = 0
    $current = Get-CimInstance Win32_Process -Filter "ProcessId = $processId"
    if ($current.CommandLine -and $Record.commandLine -ceq $current.CommandLine -and
        $Record.executable -eq $current.ExecutablePath -and
        [int]::TryParse([string]$Record.port, [ref]$port) -and $port -ge 1 -and $port -le 65535 -and
        $current.CommandLine.TrimEnd().EndsWith((' ' + (Get-MongoArguments $port)), [StringComparison]::Ordinal) -and $started) {
        try {
            [void]$process.Handle
            if ($process.StartTime.ToUniversalTime().Ticks -eq $started.ToUniversalTime().Ticks) { return $process }
        } catch [InvalidOperationException] { return }
    }
}

function Stop-MongoProcess([Diagnostics.Process]$Process) {
    if ($Process.HasExited) { return }
    # mongod's Windows shutdown event lets WiredTiger close cleanly.
    $event = [Threading.EventWaitHandle]::OpenExisting("Global\Mongo_$($Process.Id)")
    try {
        if (-not $Process.HasExited) { [void]$event.Set() }
    } finally { $event.Dispose() }
    if (-not $Process.WaitForExit(15000)) { throw 'MongoDB did not stop. Check the MongoDB log in .runtime and try again.' }
}

function Find-Mongod {
    $application = Get-Command mongod.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    $candidates = @($env:SIGNVOICE_MONGOD, $application.Source,
        (Join-Path $env:USERPROFILE 'SignVoice-ops/tools/mongodb-community-8.0.34/mongodb-win32-x86_64-windows-8.0.34/bin/mongod.exe'),
        (Join-Path $env:USERPROFILE '.cache/mongodb-binaries/mongod-x64-win32-7.0.24.exe'))
    foreach ($candidate in $candidates) {
        if ($candidate -and [IO.Path]::GetExtension($candidate) -ieq '.exe' -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
            return (Resolve-Path -LiteralPath $candidate).ProviderPath
        }
    }
    throw 'Chưa tìm thấy mongod.exe. Tải MongoDB Community Server 8.0 (Windows x64, ZIP) tại https://www.mongodb.com/try/download/community, giải nén, đặt $env:SIGNVOICE_MONGOD = ''C:\MongoDB\bin\mongod.exe'' theo đường dẫn thực tế, rồi chạy lại.'
}

function Test-PortListening([int]$Port) {
    [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains $Port
}

if (-not $Stop) {
    $node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
    $helper = Join-Path $backendRoot 'scripts/start-local-mongo.cjs'
    if (-not [IO.Path]::IsPathRooted($ConfigFile)) { $ConfigFile = Join-Path $backendRoot $ConfigFile }
    if (-not (Test-Path -LiteralPath $ConfigFile -PathType Leaf)) { throw 'Missing MongoDB configuration file.' }
    if (-not (Test-Path -LiteralPath (Join-Path $backendRoot 'node_modules/mongoose/package.json') -PathType Leaf)) {
        throw 'Backend dependencies are missing. Run: npm --prefix backend ci --include=dev'
    }
    $flags = @()
    if ($TestEnvironment) { $flags += '--test' }
    if ($Seed) { $flags += '--seed' }
    if ($RefreshSeed) { $flags += '--refresh-seed' }
    $targetJson = & $node $helper target $ConfigFile @flags
    if ($LASTEXITCODE) { throw 'MongoDB configuration rejected. Local MongoDB requires a valid loopback URI.' }
    $target = $targetJson | ConvertFrom-Json
    New-Item -ItemType Directory -Path $runtimeRoot -Force | Out-Null
} elseif (-not (Test-Path -LiteralPath $runtimeRoot -PathType Container)) { return }

$lock = $null
$newProcess = $null
$deadline = [datetime]::UtcNow.AddSeconds(120)
try {
    do {
        try { $lock = [IO.File]::Open((Join-Path $runtimeRoot 'local-mongo.lock'), 'OpenOrCreate', 'ReadWrite', 'None') }
        catch [IO.IOException] { Start-Sleep -Milliseconds 200 }
    } until ($lock -or [datetime]::UtcNow -ge $deadline)
    if (-not $lock) { throw 'Could not lock the local MongoDB state. Try again after the other launcher finishes.' }
    $record = Read-MongoState $stateFile
    $managed = Get-ManagedMongo $record
    if ($record -and -not $managed) {
        Write-Warning 'Saved MongoDB state did not match a managed process.'
        Remove-Item -LiteralPath $stateFile
    }
    if ($Stop) {
        if ($managed -and $record.owner -eq $owner) {
            if (Test-MongoUsedByTest $record.port) {
                Write-Host 'MongoDB kept running because the test environment is using it.'
                return
            }
            Stop-MongoProcess $managed
            Remove-Item -LiteralPath $stateFile
            Write-Host "SignVoice MongoDB on port $($record.port) stopped. Database files kept."
        } elseif ($managed) {
            Write-Host 'MongoDB kept running because this launcher does not own it.'
        }
        if (-not $TestEnvironment) {
            $testRecord = Read-MongoState $testMongoState
            if ($testRecord.owner -eq 'test-environment' -and (Get-ManagedMongo $testRecord)) {
                Write-Host "Test environment MongoDB on port $($testRecord.port) kept running."
            }
        }
        return
    }

    $port = [int]$target.port
    if ($TestEnvironment -and $OnReady -and (Test-MongoUsedByTest)) { throw 'The test backend is already running.' }
    if ($managed -and $record.port -ne $port) { throw 'Managed MongoDB uses a different port. Stop it before changing ports.' }
    if (-not $managed -and -not (Test-PortListening $port)) {
        if ($target.host -notin @('127.0.0.1','localhost')) {
            throw 'Automatic MongoDB startup requires 127.0.0.1 or localhost.'
        }
        $binary = Find-Mongod
        New-Item -ItemType Directory -Path (Get-MongoDataPath $port),(Split-Path -Parent $stateFile) -Force | Out-Null
        $newProcess = Start-Process -FilePath $binary -WindowStyle Hidden -PassThru `
            -WorkingDirectory $workspaceRoot -ArgumentList (Get-MongoArguments $port)
        $current = Get-CimInstance Win32_Process -Filter "ProcessId = $($newProcess.Id)"
        $record = @{ processId=$newProcess.Id; startedUtc=$newProcess.StartTime.ToUniversalTime().ToString('o');
            commandLine=$current.CommandLine; executable=$current.ExecutablePath; port=$port; owner=$owner }
        $record | ConvertTo-Json | Set-Content -LiteralPath "$stateFile.tmp" -Encoding UTF8
        [IO.File]::Move("$stateFile.tmp", $stateFile)
        $managed = $newProcess
    }

    if ($managed) {
        $deadline = [datetime]::UtcNow.AddSeconds(30)
        while (-not (Test-PortListening $port) -and -not $managed.HasExited -and [datetime]::UtcNow -lt $deadline) {
            Start-Sleep -Milliseconds 200
        }
        $listener = Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -LocalPort $port -ErrorAction SilentlyContinue |
            Where-Object OwningProcess -eq $managed.Id
        if (-not $listener -or $managed.HasExited) { throw 'Managed MongoDB could not open its loopback listener. Check the MongoDB log in .runtime.' }
    }
    $action = if ($managed) { 'init' } else { 'check' }
    $result = & $node $helper $action $ConfigFile @flags "--port=$port"
    if ($LASTEXITCODE) { throw 'Local MongoDB readiness or seed failed.' }
    if ($result -contains 'EMPTY') {
        $arguments = if ($ConfigFile -ne (Join-Path $backendRoot '.env')) { " -ConfigFile '" + $ConfigFile.Replace("'", "''") + "'" }
        Write-Host "Từ điển đang trống. Để thêm dữ liệu mẫu, chạy .\scripts\start-local-mongo.ps1 -Seed$arguments"
    } elseif ($result) { Write-Host ($result -join "`n") }
    Write-Host "MongoDB ready on loopback port $port."
    if ($OnReady) { & $OnReady $port }
} catch {
    if ($newProcess -and -not $newProcess.HasExited) {
        try { Stop-MongoProcess $newProcess }
        catch { if (-not $newProcess.HasExited) { $newProcess.Kill(); $newProcess.WaitForExit() } }
    }
    if ($newProcess -and $newProcess.HasExited -and (Test-Path -LiteralPath $stateFile)) { Remove-Item -LiteralPath $stateFile }
    throw
} finally {
    if ($lock) { $lock.Dispose() }
}
