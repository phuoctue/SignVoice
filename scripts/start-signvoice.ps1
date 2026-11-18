param(
    [Parameter(Position=0)][ValidateSet('Local','Public')][string]$Mode = 'Local',
    [switch]$Local,
    [switch]$SkipBuild,
    [string]$PublicOrigin = '',
    [string]$TrustProxy = ''
)
$ErrorActionPreference = 'Stop'
if ($Local -and $Mode -ne 'Local') { throw '-Local cannot be used with Public mode.' }
if ($Mode -eq 'Local') {
    if ($PublicOrigin) { throw 'PublicOrigin is only used in Public mode.' }
    & (Join-Path $PSScriptRoot 'start-public-server.ps1') -NoTunnel -Port 3002 -SkipBuild:$SkipBuild
} else {
    & (Join-Path $PSScriptRoot 'start-public-server.ps1') -SkipBuild:$SkipBuild -PublicOrigin $PublicOrigin -TrustProxy $TrustProxy
}
