[CmdletBinding()]
param([switch]$SkipBuild, [ValidateRange(1,65535)][int]$WebsitePort = 3003)

$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'start-signvoice.ps1') Local -SkipBuild:$SkipBuild -WebsitePort $WebsitePort
