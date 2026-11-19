$websiteCliPattern = 'next[\\/]dist[\\/]bin[\\/]next"?\s+(start|dev)\s'
$websiteWorkerPattern = 'next[\\/]dist[\\/]server[\\/]lib[\\/]start-server\.js'

function Get-WebsiteProcess($Record, [string]$ExpectedCommand) {
    if (-not $Record) { return }
    $process = Get-Process -Id $Record.processId -ErrorAction SilentlyContinue
    if ($process -and $process.ProcessName -eq 'node' -and
        $process.StartTime.ToUniversalTime().Ticks -eq ([datetime]$Record.startedUtc).ToUniversalTime().Ticks) {
        $entry = Get-CimInstance Win32_Process -Filter "ProcessId = $($process.Id)" -ErrorAction SilentlyContinue
        if ($entry.CommandLine -match $ExpectedCommand) { return $process }
    }
}

function Get-WebsiteWorkers($Process) {
    Get-CimInstance Win32_Process -Filter "ParentProcessId = $($Process.Id) AND Name = 'node.exe'" |
        Where-Object { $_.CommandLine -match $websiteWorkerPattern } |
        ForEach-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue } |
        Where-Object { $_.StartTime -ge $Process.StartTime }
}

function Stop-Website($State) {
    if (-not $State) { return }
    $process = Get-WebsiteProcess $State.process $websiteCliPattern
    $worker = Get-WebsiteProcess $State.worker $websiteWorkerPattern
    $workers = @($worker)
    if ($process -and $State.dev) {
        # Next can replace its dev worker after a config change.
        $workers += @(Get-WebsiteWorkers $process)
    }
    if ($process -and -not $process.HasExited) { Stop-Process -InputObject $process }
    foreach ($child in ($workers | Where-Object { $_ } | Sort-Object Id -Unique)) {
        if ($child -and -not $child.HasExited) { Stop-Process -InputObject $child }
    }
    $deadline = (Get-Date).AddSeconds(10)
    while ([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains $State.port) {
        if ((Get-Date) -ge $deadline) { throw "Next.js port $($State.port) is still in use." }
        Start-Sleep -Milliseconds 250
    }
}
