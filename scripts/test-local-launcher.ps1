$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$root = Join-Path ([IO.Path]::GetTempPath()) ('signvoice-launcher-' + [guid]::NewGuid())
$scripts = Join-Path $root 'scripts'
$backend = Join-Path $root 'backend'
$config = Join-Path $backend 'fixture.env'
$observed = Join-Path $backend 'observed.json'
$keys = @('NODE_ENV','SIGNVOICE_ENV_FILE','MONGODB_URI','JWT_ACCESS_SECRET','JWT_REFRESH_SECRET',
    'SESSION_CHAIN_MODE','SESSION_CHAIN_CONTROL_DB','SESSION_CHAIN_CONTROL_COLLECTION',
    'SMTP_PASS','NEXT_PROXY_ENABLED','NEXT_PROXY_ORIGIN')
$saved = @{}

function Assert-True($Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}

function Invoke-Fixture([string[]]$ConfigLines) {
    Set-Content -LiteralPath $config -Value $ConfigLines -Encoding Ascii
    if (Test-Path -LiteralPath $observed) { Remove-Item -LiteralPath $observed }
    try {
        & (Join-Path $scripts 'start-public-server.ps1') -NoTunnel -SkipAi -SkipBuild -Port $port -WebsitePort $localWebsitePort -LocalConfigFile $config
        throw 'Fixture unexpectedly returned without a startup error.'
    } catch { return $_.Exception.Message }
}

New-Item -ItemType Directory -Path $scripts,(Join-Path $backend 'scripts'),(Join-Path $backend 'dist/config') -Force | Out-Null
try {
    foreach ($key in $keys) {
        $saved[$key] = [Environment]::GetEnvironmentVariable($key,'Process')
        [Environment]::SetEnvironmentVariable($key,$null,'Process')
    }
    foreach ($name in @('start-public-server.ps1','local-website-process.ps1')) {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $scripts
    }
    $preflight = Join-Path $repo 'backend/scripts/local-launch-env.cjs'
    if (Test-Path -LiteralPath $preflight) { Copy-Item -LiteralPath $preflight -Destination (Join-Path $backend 'scripts') }
    Set-Content -LiteralPath (Join-Path $scripts 'start-local-mongo.ps1') 'param($ConfigFile, [switch]$Seed, [switch]$RefreshSeed)'
    Copy-Item -LiteralPath (Join-Path $repo 'backend/dist/config/local-mongo.js') -Destination (Join-Path $backend 'dist/config')
    Add-Content -LiteralPath (Join-Path $backend 'dist/config/local-mongo.js') "`nexports.checkLocalReplicaSet = async () => {};"
    $modules = Join-Path $backend 'node_modules'
    New-Item -ItemType Junction -Path $modules -Target (Join-Path $repo 'backend/node_modules') | Out-Null
    Set-Content -LiteralPath (Join-Path $backend 'dist/config/env.js') -Value 'exports.env = {}; exports.validateEnv = () => {};'
    Set-Content -LiteralPath (Join-Path $backend 'dist/server.js') -Value @'
const { writeFileSync } = require('node:fs');
require('dotenv').config({ path: process.env.SIGNVOICE_ENV_FILE });
const { NODE_ENV, SESSION_CHAIN_MODE, SESSION_CHAIN_CONTROL_DB, SESSION_CHAIN_CONTROL_COLLECTION, NEXT_PROXY_ENABLED, NEXT_PROXY_ORIGIN } = process.env;
writeFileSync('observed.json', JSON.stringify({ NODE_ENV, SESSION_CHAIN_MODE, SESSION_CHAIN_CONTROL_DB, SESSION_CHAIN_CONTROL_COLLECTION, NEXT_PROXY_ENABLED, NEXT_PROXY_ORIGIN }));
for (let i = 0; i < 16; i++) console.error('old unneeded ' + i);
console.error('URI mongodb://user:fixture-uri-value@127.0.0.1:27017/db');
console.error('JWT_ACCESS_SECRET="fixture spaced secret"');
console.error('Authorization: Bearer fixture-bearer-secret');
console.error("password: 'fixture spaced password'");
console.error('Failed to start server: Error: Explicit session chain mode required');
process.exitCode = 1;
'@
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $listener.Start()
    try { $port = $listener.LocalEndpoint.Port } finally { $listener.Stop() }
    do {
        $listener.Start()
        try { $localWebsitePort = $listener.LocalEndpoint.Port } finally { $listener.Stop() }
    } while ($localWebsitePort -eq $port)
    $testNextBuild = Join-Path $root 'apps/website/.next'
    $cliPath = Join-Path $root 'node_modules/next/dist/bin'
    $apiClient = Join-Path $root 'packages/api-client/dist'
    New-Item -ItemType Directory -Path $testNextBuild,$cliPath,$apiClient -Force | Out-Null
    Set-Content -LiteralPath (Join-Path $testNextBuild 'BUILD_ID') 'fixture'
    Set-Content -LiteralPath (Join-Path $apiClient 'index.js') '// fixture'
    Set-Content -LiteralPath (Join-Path $cliPath 'next') -Value @'
const assert = require('node:assert/strict');
assert.deepEqual(process.argv.slice(2, 6), ['start', '--hostname', '127.0.0.1', '--port']);
require('node:http').createServer((req, res) => {
  assert.equal(req.url, '/health');
  res.setHeader('content-type', 'application/json');
  res.end('{"status":"ok"}');
}).listen(Number(process.argv[6]), '127.0.0.1');
'@
    $local = @('MONGODB_URI=mongodb://127.0.0.1/signvoice',
        'JWT_ACCESS_SECRET=fixture-access-key-for-local-launcher',
        'JWT_REFRESH_SECRET=fixture-refresh-key-for-local-launcher')

    $message = Invoke-Fixture $local
    $actual = Get-Content -LiteralPath $observed -Raw | ConvertFrom-Json
    Assert-True ($actual.NODE_ENV -eq 'development' -and $actual.SESSION_CHAIN_MODE -eq 'compat' -and
        $actual.SESSION_CHAIN_CONTROL_DB -eq 'signvoice_local_control' -and
        $actual.SESSION_CHAIN_CONTROL_COLLECTION -eq 'transitions' -and $actual.NEXT_PROXY_ENABLED -eq 'true' -and
        $actual.NEXT_PROXY_ORIGIN -eq "http://127.0.0.1:$localWebsitePort") 'The loopback backend did not receive the Local defaults and Next proxy settings.'
    Assert-True ($message -match 'Explicit session chain mode required' -and
        $message -notmatch 'old unneeded 0\b|mongodb://|fixture-uri-value|fixture spaced|fixture-bearer-secret') 'Readiness error did not return a limited, redacted error-log tail.'
    Assert-True (-not $env:SESSION_CHAIN_MODE -and -not $env:SESSION_CHAIN_CONTROL_DB -and
        -not $env:SESSION_CHAIN_CONTROL_COLLECTION) 'The launcher leaked overrides into its caller.'
    Assert-True (((Get-Content -LiteralPath $config) -join '|') -eq ($local -join '|')) 'The launcher changed the selected configuration file.'

    $env:SESSION_CHAIN_CONTROL_DB = 'process_override'
    $null = Invoke-Fixture ($local + @('SESSION_CHAIN_CONTROL_DB=file_override','SESSION_CHAIN_CONTROL_COLLECTION=custom_transitions'))
    $actual = Get-Content -LiteralPath $observed -Raw | ConvertFrom-Json
    Assert-True ($actual.SESSION_CHAIN_CONTROL_DB -eq 'process_override' -and
        $actual.SESSION_CHAIN_CONTROL_COLLECTION -eq 'custom_transitions') 'Explicit values or process precedence were lost.'
    Remove-Item Env:SESSION_CHAIN_CONTROL_DB

    $message = Invoke-Fixture ($local + 'NODE_ENV=production')
    Assert-True ($message -match 'NODE_ENV=production' -and -not (Test-Path -LiteralPath $observed)) 'A production config reached Local startup.'
    $env:NODE_ENV = 'production'
    $message = Invoke-Fixture ($local + 'NODE_ENV=development')
    Assert-True ($message -match 'NODE_ENV=production' -and -not (Test-Path -LiteralPath $observed)) 'A production process reached Local startup.'
    Remove-Item Env:NODE_ENV

    $remote = @('MONGODB_URI=mongodb://user:fixture-remote-secret@example.invalid/signvoice') + $local[1..2]
    $message = Invoke-Fixture $remote
    Assert-True ($message -match 'MONGODB_URI.*loopback' -and $message -notmatch 'fixture-remote-secret|example\.invalid' -and
        -not (Test-Path -LiteralPath $observed)) 'A non-loopback config reached Local startup or leaked credentials.'
    $message = Invoke-Fixture @('NODE_ENV=development')
    Assert-True ($message -match 'MONGODB_URI.*JWT_ACCESS_SECRET.*JWT_REFRESH_SECRET' -and
        -not (Test-Path -LiteralPath $observed)) 'Missing settings were not reported together before startup.'
    Write-Host 'PASS: Local defaults, explicit overrides, config preservation, production/remote refusal, and redacted backend error tail.'

    $testScript = Join-Path $scripts 'start-test-environment.ps1'
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'start-test-environment.ps1') -Destination $testScript
    Set-Content -LiteralPath (Join-Path $backend '.env.test') 'MONGODB_URI=mongodb+srv://u:p@cluster-x.example.mongodb.net/signvoice_test'
    $checkMarker = Join-Path $backend 'atlas-checked'
    Set-Content -LiteralPath (Join-Path $backend 'scripts/test-atlas-target.cjs') "require('node:fs').writeFileSync(require('node:path').join(__dirname, '../atlas-checked'), 'ok');"
    & {
        $started = [Collections.Generic.List[string]]::new()
        $builds = [Collections.Generic.List[string]]::new()
        $websiteFlags = [Collections.Generic.List[string]]::new()
        $occupiedPort = $null
        function Get-NetTCPConnection {
            param($State,$LocalPort)
            Assert-True (-not (Test-Path -LiteralPath $checkMarker)) 'A port was checked after the Atlas preflight.'
            if ($LocalPort -eq $occupiedPort -or ($LocalPort -eq 8002 -and $started.Contains('AI'))) { return $true }
        }
        function flutter.bat { throw 'Test launcher attempted to build Flutter Web.' }
        function npm.cmd {
            Assert-True (Test-Path -LiteralPath $checkMarker) 'An npm build started before the Atlas preflight.'
            $builds.Add($(if ((Get-Location).ProviderPath -eq $root) { 'Next' } else { 'backend' }))
            $global:LASTEXITCODE = 0
        }
        function Invoke-RestMethod {
            param($Uri,$TimeoutSec)
            if ($Uri -match ':8002/') { return @{ ready = $started.Contains('AI') } }
            return @{ success = $started.Contains('backend'); data = @{ database = @{ connected = $true; name = 'signvoice_test' } } }
        }
        function Start-Process {
            param($FilePath,[switch]$PassThru,$WorkingDirectory,$ArgumentList,$RedirectStandardOutput,$RedirectStandardError,$WindowStyle)
            Assert-True (Test-Path -LiteralPath $checkMarker) 'A service started before the Atlas check.'
            if ($PassThru) {
                $started.Add('backend')
                $websiteFlags.Add($ArgumentList[1])
                return [pscustomobject]@{ Id = $PID; StartTime = (Get-Process -Id $PID).StartTime; HasExited = $false }
            }
            $started.Add('AI')
        }
        $testStatePath = Join-Path $root '.runtime/testing/state.json'
        $modes = @(
            @{ args=@{}; port=3004 },
            @{ args=@{ SkipBuild=$true; WebsitePort=3014 }; port=3014 }
        )
        foreach ($mode in $modes) {
            if ($websiteFlags.Count) { $started.Add('AI') }
            $launchArgs = $mode.args
            & $testScript @launchArgs
            $testState = Get-Content -Raw -LiteralPath $testStatePath | ConvertFrom-Json
            Assert-True (($started -join ',') -eq 'AI,backend' -and $testState.mongo -eq 'atlas' -and
                $testState.PSObject.Properties.Name -contains 'mongoPort' -and $null -eq $testState.mongoPort -and
                $testState.backendPid -eq $PID -and $testState.backendStartedUtc -and
                $testState.port -eq 3003 -and $testState.aiPort -eq 8002 -and $testState.database -eq 'signvoice_test' -and
                $testState.websitePort -eq $mode.port) 'Test launcher did not publish the Atlas and web state.'
            $started.Clear()
            Remove-Item -LiteralPath $checkMarker
        }
        Assert-True (($builds -join ',') -eq 'Next,backend') 'Next, backend or SkipBuild did not follow the expected builds.'
        Assert-True (($websiteFlags -join ',') -eq '--website-port=3004,--website-port=3014') 'The launcher did not pass the selected Next port.'
        $builds.Clear()
        $occupiedPort = 3004
        $testFailure = ''
        try { & $testScript } catch { $testFailure = $_.Exception.Message }
        Assert-True ($testFailure -match 'Next port 3004 occupied' -and -not (Test-Path -LiteralPath $checkMarker) -and
            $builds.Count -eq 0 -and $started.Count -eq 0) 'An occupied Next port reached the Atlas preflight or startup.'
        $occupiedPort = 8002
        $testFailure = ''
        try { & $testScript } catch { $testFailure = $_.Exception.Message }
        Assert-True ($testFailure -match '8002 occupied' -and -not (Test-Path -LiteralPath $checkMarker) -and
            $builds.Count -eq 0 -and $started.Count -eq 0) 'An occupied AI port reached the Atlas preflight or startup.'
        $occupiedPort = $null
        Set-Content -LiteralPath (Join-Path $backend 'scripts/test-atlas-target.cjs') 'process.exitCode = 1;'
        $testFailure = ''
        try { & $testScript } catch { $testFailure = $_.Exception.Message }
        Assert-True ($testFailure -match 'Atlas preflight failed' -and $builds.Count -eq 0 -and
            $started.Count -eq 0) 'An Atlas preflight failure reached a build or service startup.'
    }
    Write-Host 'PASS: Port checks precede Atlas preflight, which precedes builds and startup.'

    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'start-signvoice.ps1') -Destination $scripts
    Copy-Item -LiteralPath (Join-Path $repo 'backend/scripts/test-website.cjs') -Destination (Join-Path $backend 'scripts')
    & {
        $statePath = Join-Path $root '.runtime/public-server.json'
        $productionPath = Join-Path $backend '.env.production.local'
        $calls = [Collections.Generic.List[string]]::new()
        $fixtureWebsite = @{}
        $expectedNextPort = 3105
        $apiPort = 3101
        $origin = 'https://fixture.conveyor.cloud'
        $env:MONGODB_URI = 'fixture-mongo'
        $env:JWT_ACCESS_SECRET = 'fixture-jwt'
        $env:SMTP_PASS = 'fixture-smtp'
        $env:NEXT_PROXY_ENABLED = 'true'
        $env:NEXT_PROXY_ORIGIN = 'http://127.0.0.1:3199'
        function Test-Path {
            param([string]$LiteralPath,$PathType)
            if ($LiteralPath -eq $productionPath -or $LiteralPath -match '\\(python|conveyorcli)\.exe$') { return $true }
            Microsoft.PowerShell.Management\Test-Path @PSBoundParameters
        }
        function Get-NetTCPConnection {
            [CmdletBinding()]
            param($State,$LocalPort,$LocalAddress)
            if ($LocalPort -eq 3105) { NetTCPIP\Get-NetTCPConnection @PSBoundParameters }
        }
        function Get-CimInstance {
            [CmdletBinding()]
            param($ClassName,$Filter)
            if ($Filter -eq "Name = 'conveyorcli.exe'") { return @{ CommandLine = "conveyorcli -p ${apiPort}i" } }
            if ($Filter -eq "ProcessId = $($fixtureWebsite.process.Id)") { CimCmdlets\Get-CimInstance @PSBoundParameters; return }
            throw "Unexpected CIM lookup: $Filter"
        }
        function Invoke-RestMethod {
            param($Uri,$TimeoutSec)
            if ($Uri -eq 'http://127.0.0.1:3105/health') { return Microsoft.PowerShell.Utility\Invoke-RestMethod @PSBoundParameters }
            if ($Uri -eq "http://127.0.0.1:$apiPort/health/ready") { return @{ success = $true } }
            throw "Unexpected HTTP call: $Uri"
        }
        function Start-Process {
            param($FilePath,[switch]$PassThru,$WorkingDirectory,$ArgumentList,$RedirectStandardOutput,$RedirectStandardError,$WindowStyle)
            if ($ArgumentList -eq 'dist/server.js') {
                $calls.Add('backend')
                $expectedOrigin = "http://127.0.0.1:$expectedNextPort"
                Assert-True ($env:NODE_ENV -eq 'production' -and $env:TRUST_PROXY -eq 'loopback' -and
                    $env:PUBLIC_ORIGIN -eq $origin -and $env:NEXT_PROXY_ENABLED -eq 'true' -and
                    $env:NEXT_PROXY_ORIGIN -eq $expectedOrigin -and
                    $env:SIGNVOICE_ENV_FILE -eq $productionPath -and $env:MONGODB_URI -eq 'fixture-mongo') 'Public Express received incorrect proxy settings.'
                return [pscustomobject]@{ Id = $PID; HasExited = $false }
            }
            if ($WorkingDirectory -eq (Join-Path $root 'apps/website')) {
                $calls.Add('Next')
                $fixtureWebsite.process = Microsoft.PowerShell.Management\Start-Process @PSBoundParameters
                return $fixtureWebsite.process
            }
            throw "Unexpected process launch: $FilePath"
        }
        function Stop-Process {
            param($InputObject)
            Assert-True ($InputObject -and $InputObject.Id -eq $fixtureWebsite.process.Id) 'Attempted to stop a process outside the Public fixture.'
            Microsoft.PowerShell.Management\Stop-Process -InputObject $InputObject
        }
        function npm.cmd {
            if ((Get-Location).ProviderPath -eq $root) {
                Assert-True ($env:NODE_ENV -eq 'production' -and -not $env:MONGODB_URI -and
                    -not $env:JWT_ACCESS_SECRET -and -not $env:SMTP_PASS) 'The Public Next build inherited backend credentials.'
                if ($args[0] -eq 'run') { $calls.Add('Next build') }
            }
            $global:LASTEXITCODE = 0
        }
        function flutter { throw 'Public launcher attempted to build Flutter Web.' }

        $cliPath = Join-Path $root 'node_modules/next/dist/bin'
        New-Item -ItemType Directory -Path $cliPath -Force | Out-Null
        Set-Content -LiteralPath (Join-Path $cliPath 'next') -Value @'
const assert = require('node:assert/strict');
assert.deepEqual(process.argv.slice(2), ['start', '--hostname', '127.0.0.1', '--port', '3105']);
assert.equal(process.env.NODE_ENV, 'production');
assert.equal(process.env.API_INTERNAL_ORIGIN, 'http://127.0.0.1:3101');
assert.equal(process.env.WEBSITE_CANONICAL_ORIGIN, 'https://fixture.conveyor.cloud');
assert.equal(process.env.WEBSITE_INDEXABLE, 'false');
for (const key of ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'SMTP_PASS', 'SIGNVOICE_ENV_FILE']) {
  assert.equal(process.env[key], undefined);
}
require('node:http').createServer((req, res) => {
  assert.equal(req.url, '/health');
  res.setHeader('content-type', 'application/json');
  res.end('{"status":"ok"}');
}).listen(3105, '127.0.0.1');
'@
        $publicArgs = @{ SkipAi=$true; SkipBuild=$true; Port=$apiPort; AiPort=3181; PublicOrigin=$origin; TrustProxy='loopback' }
        $publicScript = Join-Path $scripts 'start-public-server.ps1'
        $message = ''
        try { & $publicScript -Port 3005 -TrustProxy loopback } catch { $message = $_.Exception.Message }
        Assert-True ($message -match 'WebsitePort must differ' -and $calls.Count -eq 0) 'Public did not default to a distinct Next port.'
        Remove-Item -LiteralPath (Join-Path $testNextBuild 'BUILD_ID')
        foreach ($reservedPort in @(3002,3003,3004,8001,8002)) {
            $message = ''
            try { & $publicScript @publicArgs -WebsitePort $reservedPort } catch { $message = $_.Exception.Message }
            Assert-True ($message -match "WebsitePort $reservedPort is reserved" -and $calls.Count -eq 0) "Public did not refuse reserved website port $reservedPort before startup."
        }
        $message = ''
        try { & $publicScript @publicArgs -WebsitePort $expectedNextPort } catch { $message = $_.Exception.Message }
        Assert-True ($message -match 'Next production build is missing' -and $calls.Count -eq 0) 'Public started with no Next production build.'
        Set-Content -LiteralPath (Join-Path $testNextBuild 'BUILD_ID') 'fixture'
        try {
            $publicArgs.SkipBuild = $false
            & $publicScript @publicArgs -WebsitePort $expectedNextPort
            $publicState = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
            Assert-True (($calls -join ',') -eq 'Next build,Next,backend' -and $publicState.managedWebsite.port -eq 3105 -and
                $publicState.publicOrigin -eq $origin) 'Public did not record the Next process and tunnel origin.'

            $calls.Clear()
            $previousWebsite = $fixtureWebsite.process
            $publicArgs.SkipBuild = $true
            & $publicScript @publicArgs -WebsitePort $expectedNextPort
            $publicState = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
            Assert-True (($calls -join ',') -eq 'Next,backend' -and $publicState.managedWebsite.port -eq 3105 -and $previousWebsite.HasExited -and
                $env:NEXT_PROXY_ORIGIN -eq 'http://127.0.0.1:3199' -and $env:SMTP_PASS -eq 'fixture-smtp') 'Public SkipBuild did not replace Next or leaked environment overrides.'
        } finally {
            if ($fixtureWebsite.process -and -not $fixtureWebsite.process.HasExited) { Stop-Process -InputObject $fixtureWebsite.process }
        }

        Set-Content -LiteralPath $publicScript -Value @'
param([switch]$SkipBuild,[string]$PublicOrigin,[string]$TrustProxy,[int]$WebsitePort)
[pscustomobject]@{ WebsitePort = $WebsitePort; TrustProxy = $TrustProxy }
'@
        $signvoice = Join-Path $scripts 'start-signvoice.ps1'
        $defaults = & $signvoice Public -TrustProxy loopback
        Assert-True ($defaults.WebsitePort -eq 0 -and $defaults.TrustProxy -eq 'loopback') 'The Public wrapper did not leave port selection to the launcher or preserve trust.'
        $explicit = & $signvoice Public -TrustProxy loopback -WebsitePort 3105
        Assert-True ($explicit.WebsitePort -eq 3105) 'The Public wrapper dropped the custom Next port.'
    }
    Write-Host 'PASS: Public Next isolation, loopback proxy and SkipBuild.'
} finally {
    foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key,$saved[$key],'Process') }
    if (Test-Path -LiteralPath $modules) { (Get-Item -LiteralPath $modules).Delete() }
    $resolved = (Resolve-Path -LiteralPath $root).ProviderPath
    if ($resolved -eq $root) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
