param(
    [Parameter(Position=0)][ValidateSet('Local','Public')][string]$Mode = 'Local',
    [switch]$Local,
    [switch]$SkipBuild,
    [string]$PublicOrigin = '',
    [string]$TrustProxy = '',
    [ValidateRange(1,65535)][int]$WebsitePort = 3003,
    [string]$LocalConfigFile = '',
    [switch]$Seed,
    [switch]$RefreshSeed
)
$ErrorActionPreference = 'Stop'
if ($Local -and $Mode -ne 'Local') { throw '-Local cannot be used with Public mode.' }
if ($Mode -eq 'Local') {
    if ($PublicOrigin) { throw 'PublicOrigin is only used in Public mode.' }
    & (Join-Path $PSScriptRoot 'start-public-server.ps1') -NoTunnel -Port 3002 -SkipBuild:$SkipBuild -WebsitePort $WebsitePort -LocalConfigFile $LocalConfigFile -Seed:$Seed -RefreshSeed:$RefreshSeed
} else {
    if ($LocalConfigFile -or $Seed -or $RefreshSeed) {
        throw 'LocalConfigFile, Seed and RefreshSeed are only used in Local mode.'
    }
    $options = @{ SkipBuild=$SkipBuild; PublicOrigin=$PublicOrigin; TrustProxy=$TrustProxy }
    if ($PSBoundParameters.ContainsKey('WebsitePort')) { $options.WebsitePort = $WebsitePort }
    & (Join-Path $PSScriptRoot 'start-public-server.ps1') @options
}
