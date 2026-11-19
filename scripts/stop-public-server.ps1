param([switch]$KeepServices, [switch]$Local)
$ErrorActionPreference = 'Stop'
$workspaceRoot = Split-Path -Parent $PSScriptRoot
$stateFile = Join-Path $workspaceRoot $(if ($Local) { '.runtime/local-server.json' } else { '.runtime/public-server.json' })
if (-not (Test-Path -LiteralPath $stateFile)) {
    if ($Local -and -not $KeepServices) { & (Join-Path $PSScriptRoot 'start-local-mongo.ps1') -Stop }
    Write-Host 'No managed server state found for this mode.'
    return
}
$serverState = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
$serverProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $($serverState.processId)" -ErrorAction SilentlyContinue
if ($serverProcess) {
    $listener = Get-NetTCPConnection -State Listen -LocalPort $serverState.port -ErrorAction SilentlyContinue
    if ($serverProcess.Name -ne 'node.exe' -or $serverProcess.CommandLine -notmatch 'dist[\\/]server\.js' -or
        ($serverState.startedUtc -and (Get-Process -Id $serverState.processId).StartTime.ToUniversalTime().Ticks -ne ([datetime]$serverState.startedUtc).ToUniversalTime().Ticks) -or
        -not ($listener | Where-Object { $_.OwningProcess -eq $serverState.processId })) {
        if (-not $Local) { throw 'Saved process does not match the SignVoice public server; it was not stopped.' }
        Write-Warning 'Saved process does not match the SignVoice local server; it was not stopped.'
    } else {
        Stop-Process -Id $serverState.processId
        if ($Local) { Wait-Process -Id $serverState.processId -Timeout 10 -ErrorAction SilentlyContinue }
    }
}
if ($Local -and $serverState.managedWebsite) {
    . (Join-Path $PSScriptRoot 'local-website-process.ps1')
    Stop-Website $serverState.managedWebsite
}
function Stop-Managed($Record, [string]$ExpectedName, [string]$Pattern) {
    if (-not $Record) { return }
    $managed = Get-CimInstance Win32_Process -Filter "ProcessId = $($Record.processId)" -ErrorAction SilentlyContinue
    if (-not $managed) { return }
    if ($managed.Name -ne $ExpectedName -or $managed.CommandLine -notmatch $Pattern -or
        (Get-Process -Id $Record.processId).StartTime.ToUniversalTime().Ticks -ne ([datetime]$Record.startedUtc).ToUniversalTime().Ticks) {
        Write-Warning "Process $($Record.processId) no longer matches its saved identity; not stopped."
        return
    }
    Stop-Process -Id $managed.ProcessId
    if ($Local) { Wait-Process -Id $managed.ProcessId -Timeout 10 -ErrorAction SilentlyContinue }
}
if (-not $KeepServices) {
    if (-not $Local) {
        Stop-Managed $serverState.managedTunnel 'conveyorcli.exe' ('(?:-p|--ports)\s+' + [regex]::Escape("$($serverState.port)i") + '(?:\s|$)')
        Stop-Managed $serverState.managedTunnelWrapper 'python.exe' 'conveyor-tunnel.py'
    }
    Stop-Managed $serverState.managedAi 'python.exe' 'uvicorn.*ai_service.server'
    Stop-Managed $serverState.managedAiWrapper 'powershell.exe' 'start-ai-service.ps1'
}
Remove-Item -LiteralPath $stateFile
if ($Local) {
    if (-not $KeepServices) { & (Join-Path $PSScriptRoot 'start-local-mongo.ps1') -Stop }
    Write-Host 'SignVoice local server stopped.'
}
else { Write-Host 'SignVoice public server stopped.' }
