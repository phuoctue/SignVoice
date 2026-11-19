param(
    [Parameter(Position=0)][ValidateSet('Local','Public')][string]$Mode = 'Local',
    [switch]$Local,
    [switch]$SkipBuild,
    [string]$PublicOrigin = '',
    [string]$TrustProxy = '',
    [switch]$NoWebsite,
    [ValidateRange(1,65535)][int]$WebsitePort = 3003,
    [string]$LocalConfigFile = ''
)
$ErrorActionPreference = 'Stop'
if ($Local -and $Mode -ne 'Local') { throw '-Local cannot be used with Public mode.' }
if ($Mode -eq 'Local') {
    if ($PublicOrigin) { throw 'PublicOrigin is only used in Public mode.' }
    $nextPort = if ($NoWebsite) { 0 } else { $WebsitePort }
    & (Join-Path $PSScriptRoot 'start-public-server.ps1') -NoTunnel -Port 3002 -SkipBuild:$SkipBuild -WebsitePort $nextPort -LocalConfigFile $LocalConfigFile
} else {
    if ($NoWebsite -or $LocalConfigFile -or $PSBoundParameters.ContainsKey('WebsitePort')) {
        throw 'NoWebsite, WebsitePort and LocalConfigFile are only used in Local mode.'
    }
    & (Join-Path $PSScriptRoot 'start-public-server.ps1') -SkipBuild:$SkipBuild -PublicOrigin $PublicOrigin -TrustProxy $TrustProxy
}
