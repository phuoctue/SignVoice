param(
  [Parameter(Mandatory=$true)][string]$ApkPath,
  [ValidateSet('android-arm64','android-x64','android-arm,android-arm64,android-x64')]
  [string]$TargetPlatform = 'android-arm64'
)
$ErrorActionPreference = 'Stop'
$abiNames = @{'android-arm'='armeabi-v7a'; 'android-arm64'='arm64-v8a'; 'android-x64'='x86_64'}
$expected = @($TargetPlatform.Split(',') | ForEach-Object { $abiNames[$_] } | Sort-Object)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $ApkPath).Path)
try {
  $packaged = @($archive.Entries | Where-Object { $_.FullName -match '^lib/[^/]+/[^/]+\.so$' } |
    ForEach-Object { $_.FullName.Split('/')[1] } | Sort-Object -Unique)
  if ($packaged.Count -ne $expected.Count -or @(Compare-Object $expected $packaged).Count) {
    throw "APK ABI mismatch. Requested: $($expected -join ', '); packaged: $($packaged -join ', ')."
  }
  foreach ($abi in $expected) {
    foreach ($library in @('libapp.so','libflutter.so')) {
      if (-not $archive.GetEntry("lib/$abi/$library")) {
        throw "Incomplete APK: lib/$abi/$library is missing."
      }
    }
  }
  $hasRegistrant = $false
  foreach ($dex in @($archive.Entries | Where-Object { $_.FullName -match '^classes[0-9]*\.dex$' })) {
    $reader = [IO.StreamReader]::new($dex.Open(), [Text.Encoding]::UTF8)
    try {
      if ($reader.ReadToEnd().Contains('Lio/flutter/plugins/GeneratedPluginRegistrant;')) {
        $hasRegistrant = $true
        break
      }
    } finally { $reader.Dispose() }
  }
  if (-not $hasRegistrant) {
    throw 'APK is missing GeneratedPluginRegistrant. Rebuild with plugin generation enabled (omit --no-pub); do not delete the generated registrant.'
  }
  Write-Output "Verified complete Flutter libraries for: $($expected -join ', ')"
} finally { $archive.Dispose() }
