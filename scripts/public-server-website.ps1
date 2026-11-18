function Get-WebsiteCli([string]$Root) {
    Join-Path $Root 'node_modules/next/dist/bin/next'
}

function Stop-ManagedWebsite($Record, [string]$Root, [int]$WebsitePort) {
    if (-not $Record) { return }
    $process = Get-Process -Id ([int]$Record.processId) -ErrorAction SilentlyContinue
    if (-not $process) { return }
    $managed = Get-CimInstance Win32_Process -Filter "ProcessId = $($process.Id)" -ErrorAction SilentlyContinue
    if (-not $managed) { return }
    $command = '(?:^|\s)"' + [regex]::Escape((Get-WebsiteCli $Root)) + '" start --hostname 127\.0\.0\.1 --port ' + $WebsitePort + '\s*$'
    if ($managed.Name -ne 'node.exe' -or $managed.CommandLine -notmatch $command -or
        $managed.ParentProcessId -ne $Record.parentProcessId) {
        Write-Warning 'Saved website process identity does not match; the process was left running.'
        return
    }
    try {
        if ($process.StartTime.ToUniversalTime().Ticks -ne ([datetime]$Record.startedUtc).ToUniversalTime().Ticks) { return }
        Stop-Process -InputObject $process
    } catch {
        if (-not $process.HasExited) { throw }
    }
    if (-not $process.WaitForExit(5000)) { throw 'Managed website did not exit.' }
    $deadline = (Get-Date).AddSeconds(2)
    while (Get-NetTCPConnection -State Listen -LocalPort $WebsitePort -OwningProcess $process.Id -ErrorAction SilentlyContinue) {
        if ((Get-Date) -ge $deadline) { return }
        Start-Sleep -Milliseconds 100
    }
}

function Save-WebsiteState($State) {
    $temporaryState = "$stateFile.website-$PID.tmp"
    try {
        $State | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $temporaryState -Encoding UTF8
        [IO.File]::Replace($temporaryState, $stateFile, [NullString]::Value)
    } finally {
        Remove-Item -LiteralPath $temporaryState -ErrorAction SilentlyContinue
    }
}

function Clear-ManagedWebsiteRecord($State) {
    if ($State.PSObject.Properties['managedWebsite']) {
        $State.PSObject.Properties.Remove('managedWebsite')
        Save-WebsiteState $State
    }
}

function Start-ManagedWebsite($State) {
    $websiteRoot = Join-Path $workspaceRoot 'apps/website'
    $cli = Get-WebsiteCli $workspaceRoot
    $buildIdFile = Join-Path $websiteRoot '.next/BUILD_ID'
    if (-not (Test-Path -LiteralPath $cli -PathType Leaf) -or -not (Test-Path -LiteralPath $buildIdFile -PathType Leaf)) {
        throw 'Missing production website artifacts. Install and build the root npm workspaces first.'
    }
    $buildId = (Get-Content -LiteralPath $buildIdFile -Raw).Trim()
    if (-not $buildId -or ($State.websiteBuildId -and $State.websiteBuildId -cne $buildId)) {
        throw 'Website build ID changed. Use a full pinned release restart.'
    }
    if (Get-NetTCPConnection -State Listen -LocalPort $WebsitePort -ErrorAction SilentlyContinue) {
        throw 'Website port is occupied; the listener was left running.'
    }
    $websiteEnvironment = @{
        NODE_ENV='production'; API_INTERNAL_ORIGIN="http://127.0.0.1:$Port"
        WEBSITE_CANONICAL_ORIGIN=$PublicOrigin; WEBSITE_INDEXABLE='true'
    }
    $priorWebsiteEnvironment = @{}
    try {
        foreach ($key in $websiteEnvironment.Keys) {
            $priorWebsiteEnvironment[$key] = [Environment]::GetEnvironmentVariable($key,'Process')
            [Environment]::SetEnvironmentVariable($key,$websiteEnvironment[$key],'Process')
        }
        $website = Start-Process -FilePath $nodeExecutable -WindowStyle Hidden -PassThru -WorkingDirectory $websiteRoot `
            -ArgumentList @("`"$cli`"",'start','--hostname','127.0.0.1','--port',"$WebsitePort") `
            -RedirectStandardOutput (Join-Path $runtimeRoot 'public-website.log') `
            -RedirectStandardError (Join-Path $runtimeRoot 'public-website.error.log')
    } finally {
        foreach ($key in $priorWebsiteEnvironment.Keys) {
            [Environment]::SetEnvironmentVariable($key,$priorWebsiteEnvironment[$key],'Process')
        }
    }
    try {
        $record = Process-Record $website.Id
        if (-not $record) { throw 'Website exited before startup.' }
        $record.parentProcessId = $PID
        $State | Add-Member -NotePropertyName managedWebsite -NotePropertyValue $record -Force
        $State | Add-Member -NotePropertyName websiteBuildId -NotePropertyValue $buildId -Force
        Save-WebsiteState $State
        $health = Wait-Health "http://127.0.0.1:$WebsitePort/health" 20 $website.Id
        $listeners = @(Get-NetTCPConnection -State Listen -LocalPort $WebsitePort -ErrorAction SilentlyContinue)
        if ($health.status -cne 'ok' -or -not $listeners.Count -or
            @($listeners | Where-Object { $_.OwningProcess -ne $website.Id -or $_.LocalAddress -ne '127.0.0.1' }).Count) {
            throw 'Managed website did not acquire a healthy loopback listener.'
        }
    } catch {
        try {
            if (-not $website.HasExited) { Stop-Process -InputObject $website }
        } catch {
            if (-not $website.HasExited) { throw }
        }
        if (-not $website.WaitForExit(5000)) { throw 'Failed website launch did not exit.' }
        Clear-ManagedWebsiteRecord $State
        throw
    }
}
