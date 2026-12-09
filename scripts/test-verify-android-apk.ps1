$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$fixture = Join-Path ([IO.Path]::GetTempPath()) ("signvoice-apk-check-" + [guid]::NewGuid() + '.apk')
$verify = Join-Path $PSScriptRoot 'verify-android-apk.ps1'
try {
    foreach ($withRegistrant in @($false, $true)) {
        $archive = [IO.Compression.ZipFile]::Open($fixture, 'Create')
        try {
            foreach ($name in @('lib/arm64-v8a/libapp.so', 'lib/arm64-v8a/libflutter.so')) {
                $archive.CreateEntry($name) | Out-Null
            }
            $writer = [IO.StreamWriter]::new($archive.CreateEntry('classes2.dex').Open())
            try {
                $writer.Write($(if ($withRegistrant) { 'Lio/flutter/plugins/GeneratedPluginRegistrant;' } else { 'Lcom/example/sign_voice/MainActivity;' }))
            } finally { $writer.Dispose() }
        } finally { $archive.Dispose() }
        $failure = $null
        try { & $verify -ApkPath $fixture -TargetPlatform android-arm64 | Out-Null }
        catch { $failure = $_.Exception.Message }
        if ($withRegistrant -and $failure) { throw "Complete APK was rejected: $failure" }
        if (-not $withRegistrant -and $failure -notlike '*GeneratedPluginRegistrant*') {
            throw 'APK without plugin registration must be rejected, even when both Flutter libraries exist.'
        }
        Remove-Item -LiteralPath $fixture
    }
    Write-Output 'PASS: missing plugin registrant rejected; registrant in secondary DEX accepted.'
} finally {
    if (Test-Path -LiteralPath $fixture) { Remove-Item -LiteralPath $fixture }
}
