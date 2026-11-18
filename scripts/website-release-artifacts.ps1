param(
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$ExpectedSha,
    [Parameter(Mandatory,ParameterSetName='Write')][switch]$Write,
    [Parameter(Mandatory,ParameterSetName='Verify')][ValidatePattern('^[a-f0-9]{64}$')][string]$ManifestSha256
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $root '.runtime'
$manifest = Join-Path $runtime 'website-artifacts.json'
$head = & git -C $root rev-parse HEAD
if ($LASTEXITCODE -or $head -cne $ExpectedSha) { throw 'Checkout does not match artifact release SHA.' }
if (-not $Write -and (Get-FileHash -LiteralPath $manifest -Algorithm SHA256).Hash -ne $ManifestSha256) {
    throw 'Manifest SHA256 does not match the release pin.'
}

foreach ($entry in 'backend/dist/server.js','build/web/index.html','apps/website/.next/BUILD_ID') {
    if (-not (Test-Path -LiteralPath (Join-Path $root $entry) -PathType Leaf)) { throw "Missing release artifact: $entry" }
}
$files = foreach ($directory in 'backend/dist','build/web','packages/api-client/dist','apps/website/public',
    'apps/website/.next/server','apps/website/.next/static') {
    $entries = @(Get-ChildItem -LiteralPath (Join-Path $root $directory) -Recurse -File -Force)
    if (-not $entries.Count) { throw "Empty release artifact directory: $directory" }
    $entries
}
$files += Get-ChildItem -LiteralPath (Join-Path $root 'apps/website/.next') -File -Force |
    Where-Object Name -notin @('trace','trace-build')
$files += Get-Item -LiteralPath (Join-Path $root 'package-lock.json'), (Join-Path $root 'backend/package-lock.json')
$hashes = foreach ($file in ($files | Sort-Object FullName)) {
    [ordered]@{
        path = $file.FullName.Substring($root.Length + 1).Replace('\','/')
        sha256 = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    }
}
$snapshot = [ordered]@{ sha = $ExpectedSha; files = @($hashes) } | ConvertTo-Json -Depth 4 -Compress
if ($Write) {
    New-Item -ItemType Directory -Path $runtime -Force | Out-Null
    [IO.File]::WriteAllText($manifest, $snapshot)
    (Get-FileHash -LiteralPath $manifest -Algorithm SHA256).Hash.ToLowerInvariant()
} elseif ([IO.File]::ReadAllText($manifest) -cne $snapshot) {
    throw 'Release artifact paths or hashes do not match the manifest.'
}
