param([switch]$Live)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$root = Join-Path ([IO.Path]::GetTempPath()) ('signvoice-mongo-' + [guid]::NewGuid())
$backend = Join-Path $root 'backend'
$scripts = Join-Path $root 'scripts'
$launcher = Join-Path $scripts 'start-local-mongo.ps1'
$stopper = Join-Path $scripts 'stop-public-server.ps1'
$config = Join-Path $backend 'mongo.fixture'
$state = Join-Path $root '.runtime/local-mongo.json'
$testing = Join-Path $root '.runtime/testing'
$testMongoState = Join-Path $testing 'local-mongo.json'
$testServerState = Join-Path $testing 'state.json'
$previousPath = $env:PATH
$previousBinary = $env:SIGNVOICE_MONGOD
$previousProfile = $env:USERPROFILE
$previousUri = $env:MONGODB_URI
$unrelated = $null

function Assert-True($Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}
function Get-FreePort {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $listener.Start()
    try { return $listener.LocalEndpoint.Port } finally { $listener.Stop() }
}
function Assert-LaunchError([string]$Pattern, [switch]$TestEnvironment) {
    $message = ''
    try { & $launcher -ConfigFile $config -TestEnvironment:$TestEnvironment } catch { $message = $_.Exception.Message }
    Assert-True ($message -match $Pattern -and $message -notmatch 'fixture-secret|example\.invalid') "Unexpected launcher result: $message"
}

Assert-True (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'start-local-mongo.ps1')) 'Missing the one-command local MongoDB launcher.'
New-Item -ItemType Directory -Path $scripts,(Join-Path $backend 'scripts') -Force | Out-Null
Push-Location $root
try {
    foreach ($name in @('start-local-mongo.ps1','stop-public-server.ps1')) {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $scripts
    }
    foreach ($name in @('start-local-mongo.cjs','seed-local-dictionary.ts','test-refresh-local-dictionary.cjs')) {
        Copy-Item -LiteralPath (Join-Path $repo "backend/scripts/$name") -Destination (Join-Path $backend 'scripts')
    }
    New-Item -ItemType Junction -Path (Join-Path $backend 'node_modules') -Target (Join-Path $repo 'backend/node_modules') | Out-Null
    New-Item -ItemType Junction -Path (Join-Path $backend 'src') -Target (Join-Path $repo 'backend/src') | Out-Null

    $port = Get-FreePort
    Set-Content -LiteralPath $config 'MONGODB_URI="mongodb://user:fixture-secret@example.invalid/signvoice?replicaSet=rs0"'
    Assert-LaunchError 'loopback'
    Assert-True (-not (Test-Path -LiteralPath $state)) 'Refusal created MongoDB state.'
    Set-Content -LiteralPath $config 'MONGODB_URI=mongodb+srv://example.invalid/signvoice_test'
    Assert-LaunchError 'loopback' -TestEnvironment
    Assert-True (-not (Test-Path -LiteralPath $state)) 'Refused test configuration created MongoDB state.'
    Set-Content -LiteralPath $config "MONGODB_URI=mongodb://127.0.0.1:$port/signvoice?replicaSet=rs0&proxyHost=example.invalid"
    Assert-LaunchError 'loopback'
    Set-Content -LiteralPath $config "MONGODB_URI='mongodb://127.0.0.1:$port/signvoice?replicaSet=rs0'"

    & {
        $pathBin = Join-Path $root 'path bin'
        $overrideBin = Join-Path $root 'override bin'
        $profile = Join-Path $root 'profile'
        $opsBin = Join-Path $profile 'SignVoice-ops/tools/mongodb-community-8.0.34/mongodb-win32-x86_64-windows-8.0.34/bin'
        $cache = Join-Path $profile '.cache/mongodb-binaries'
        New-Item -ItemType Directory -Path $pathBin,$overrideBin,$opsBin,$cache -Force | Out-Null
        $opsExe = Join-Path $opsBin 'mongod.exe'
        $cacheExe = Join-Path $cache 'mongod-x64-win32-7.0.24.exe'
        $env:PATH = "$pathBin;$(Split-Path -Parent (Get-Command node.exe).Source)"
        $env:SIGNVOICE_MONGOD = Join-Path $overrideBin 'mongod.exe'
        $env:USERPROFILE = $profile
        $pathExe = Join-Path $pathBin 'mongod.exe'
        $launch = @{}
        function Start-Process { param($FilePath) $launch.binary = $FilePath; throw 'Launch intercepted' }
        foreach ($exe in @($pathExe,$env:SIGNVOICE_MONGOD,$opsExe,$cacheExe)) {
            New-Item -ItemType File -Path $exe | Out-Null
        }
        foreach ($exe in @($env:SIGNVOICE_MONGOD,$pathExe,$opsExe,$cacheExe)) {
            Assert-LaunchError 'Launch intercepted'
            Assert-True ($launch.binary -eq $exe) "Expected resolver to select $exe. Got $($launch.binary)."
            Remove-Item -LiteralPath $exe
        }
        Assert-LaunchError 'MongoDB Community Server.*SIGNVOICE_MONGOD'
    }
    $env:PATH = $previousPath
    $env:SIGNVOICE_MONGOD = $previousBinary
    $env:USERPROFILE = $previousProfile
    Write-Host 'PASS: non-loopback refusal in both modes, proxy refusal, binary precedence, missing-binary guidance'

    if ($Live) {
        Set-Location $backend
        $output = & $launcher -ConfigFile $config 6>&1 | Out-String
        Assert-True ($output -match 'start-local-mongo\.ps1.*-Seed') 'An empty database did not print the seed command.'
        $firstState = Get-Content -LiteralPath $state -Raw
        $managed = $firstState | ConvertFrom-Json
        $dataPath = Join-Path $root ".runtime\mongo-local-$port"
        Assert-True ($managed.commandLine -like ('*' + $dataPath + '*')) 'Data path was not rooted at the launcher workspace.'
        Assert-True ($managed.owner -eq 'local-launcher') 'Local mongod is missing its launcher owner.'
        $testConfig = Join-Path $backend 'test.fixture'
        Set-Content -LiteralPath $testConfig "MONGODB_URI=mongodb://127.0.0.1:$port/signvoice_test?replicaSet=rs0"
        $testOutput = & $launcher -ConfigFile $testConfig -TestEnvironment 6>&1 | Out-String
        Assert-True ($testOutput -notmatch 'start-local-mongo\.ps1.*-Seed') 'The test environment suggested a development dictionary seed.'
        & $launcher -ConfigFile $config -Seed
        $refreshTest = Join-Path $backend 'scripts/test-refresh-local-dictionary.cjs'
        & node (Join-Path $backend 'node_modules/tsx/dist/cli.mjs') $refreshTest prepare $port
        Assert-True ($LASTEXITCODE -eq 0) 'Could not prepare the legacy and unrelated seed fixtures.'
        & $launcher -ConfigFile $config -Seed -RefreshSeed
        & $launcher -ConfigFile $config -Seed -RefreshSeed
        & node (Join-Path $backend 'node_modules/tsx/dist/cli.mjs') $refreshTest verify $port
        Assert-True ($LASTEXITCODE -eq 0) 'Seed refresh did not preserve unrelated records or fixture metadata.'
        Write-Host 'PASS: repeatable refresh of marked and exact legacy fixtures, with unrelated and customized legacy records preserved'
        $output = & $launcher -ConfigFile $config 6>&1 | Out-String
        Assert-True ($output -notmatch 'start-local-mongo\.ps1.*-Seed') 'The seeded database still appears empty.'
        Assert-True ((Get-Content -LiteralPath $state -Raw) -ceq $firstState) 'The next start changed MongoDB process identity.'

        Remove-Item -LiteralPath $state
        & $launcher -ConfigFile $config
        Assert-True (-not (Test-Path -LiteralPath $state)) 'Launcher claimed ownership of an existing listener.'
        & $stopper -Local
        Assert-True (Get-Process -Id $managed.processId -ErrorAction SilentlyContinue) 'Stop terminated the unowned listener.'

        $unrelatedPort = Get-FreePort
        $unrelatedData = New-Item -ItemType Directory -Path (Join-Path $root 'unrelated data')
        $unrelated = Start-Process -FilePath $managed.executable -WindowStyle Hidden -PassThru -ArgumentList @(
            '--bind_ip','127.0.0.1','--port',"$unrelatedPort",'--dbpath',('"' + $unrelatedData.FullName + '"'),
            '--logpath',('"' + (Join-Path $root 'unrelated.log') + '"'))
        $foreign = Get-CimInstance Win32_Process -Filter "ProcessId = $($unrelated.Id)"
        @{ processId=$unrelated.Id; startedUtc=$unrelated.StartTime.ToUniversalTime().ToString('o');
            executable=$managed.executable; commandLine=$foreign.CommandLine; port=$unrelatedPort; owner='local-launcher' } |
            ConvertTo-Json | Set-Content -LiteralPath $state
        & $stopper -Local
        Assert-True (-not $unrelated.HasExited) 'Stop terminated an unrelated mongod.'
        $managed.startedUtc = ([datetime]$managed.startedUtc).AddSeconds(-1).ToString('o')
        $managed | ConvertTo-Json | Set-Content -LiteralPath $state
        & $stopper -Local
        Assert-True (Get-Process -Id ($firstState | ConvertFrom-Json).processId -ErrorAction SilentlyContinue) 'Stop accepted a stale start time.'
        Set-Content -LiteralPath $state $firstState

        New-Item -ItemType Directory -Path $testing -Force | Out-Null
        & $launcher -ConfigFile $testConfig -TestEnvironment -OnReady {
            param([int]$MongoPort)
            @{ backendPid=$PID; backendStartedUtc=(Get-Process -Id $PID).StartTime.ToUniversalTime().ToString('o'); mongoPort=$MongoPort } |
                ConvertTo-Json | Set-Content -LiteralPath $testServerState
        }
        $duplicateError = ''
        try { & $launcher -ConfigFile $testConfig -TestEnvironment -OnReady { throw 'Duplicate backend callback ran.' } }
        catch { $duplicateError = $_.Exception.Message }
        Assert-True ($duplicateError -match 'test backend is already running') 'A second test launch could replace the active backend record.'
        $output = & $stopper -Local 6>&1 | Out-String
        Assert-True (Get-Process -Id $managed.processId -ErrorAction SilentlyContinue) 'Local stop killed the mongod used by the test backend.'
        Assert-True ($output -match 'test environment') 'Local stop did not explain why shared MongoDB stayed running.'
        $staleTestServer = Get-Content -LiteralPath $testServerState -Raw | ConvertFrom-Json
        $staleTestServer.backendStartedUtc = ([datetime]$staleTestServer.backendStartedUtc).AddSeconds(-1).ToString('o')
        $staleTestServer | ConvertTo-Json | Set-Content -LiteralPath $testServerState

        $testPort = Get-FreePort
        Set-Content -LiteralPath $testConfig "MONGODB_URI=mongodb://127.0.0.1:$testPort/signvoice_test?replicaSet=rs0"
        & $launcher -ConfigFile $testConfig -TestEnvironment
        $testMongo = Get-Content -LiteralPath $testMongoState -Raw | ConvertFrom-Json
        Assert-True ($testMongo.owner -eq 'test-environment' -and $testMongo.processId -ne $managed.processId) 'Test mongod did not get separate ownership.'

        $output = & $stopper -Local 6>&1 | Out-String
        Assert-True (-not (Get-Process -Id $managed.processId -ErrorAction SilentlyContinue)) 'Managed mongod did not stop.'
        Assert-True (Get-Process -Id $testMongo.processId -ErrorAction SilentlyContinue) 'Local stop killed test-owned mongod.'
        Assert-True ($output -match 'Test environment MongoDB.*kept running') 'Local stop did not report the preserved test mongod.'
        Assert-True (Test-Path -LiteralPath (Join-Path $dataPath 'WiredTiger')) 'Stop removed MongoDB data.'
        Set-Content -LiteralPath $config "MONGODB_URI=mongodb://127.0.0.1:$unrelatedPort/signvoice"
        Assert-LaunchError 'readiness or seed failed'
        Assert-True (-not (Test-Path -LiteralPath $state) -and -not $unrelated.HasExited) 'Standalone refusal modified the existing listener.'
        Write-Host 'PASS: rs0 startup, seed, repeat startup, shared and test-owned MongoDB, guarded stop, retained data, standalone refusal'
    }
} finally {
    try {
        if (Test-Path -LiteralPath $testServerState) { Remove-Item -LiteralPath $testServerState }
        if (Test-Path -LiteralPath $testMongoState) { & $launcher -Stop -TestEnvironment }
        if ($firstState -and (Get-Process -Id ($firstState | ConvertFrom-Json).processId -ErrorAction SilentlyContinue)) {
            Set-Content -LiteralPath $state $firstState
            & $stopper -Local
        }
    } finally {
        if ($unrelated -and -not $unrelated.HasExited) { $unrelated.Kill(); $unrelated.WaitForExit() }
        $env:PATH = $previousPath
        $env:SIGNVOICE_MONGOD = $previousBinary
        $env:USERPROFILE = $previousProfile
        $env:MONGODB_URI = $previousUri
        Pop-Location
        $resolved = (Resolve-Path -LiteralPath $root).Path
        if ((Split-Path -Parent $resolved) -eq [IO.Path]::GetTempPath().TrimEnd('\') -and
            (Split-Path -Leaf $resolved) -like 'signvoice-mongo-*') {
            foreach ($junction in @('node_modules','src')) {
                $link = [IO.DirectoryInfo]::new((Join-Path $backend $junction))
                if ($link.Exists) { $link.Delete() }
            }
            Remove-Item -LiteralPath $resolved -Recurse -Force
        }
    }
}
