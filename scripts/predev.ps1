$ErrorActionPreference = 'SilentlyContinue'

$port = 5000
$envPath = Join-Path $PSScriptRoot '..\.env'
if (Test-Path $envPath) {
    $portLine = Get-Content $envPath | Where-Object { $_ -match '^PORT\s*=' } | Select-Object -First 1
    if ($portLine) {
        $parsedPort = ($portLine -replace '^PORT\s*=\s*', '').Trim()
        if ($parsedPort -match '^\d+$') {
            $port = [int]$parsedPort
        }
    }
}

$pids = @()

$listeners = Get-NetTCPConnection -State Listen -LocalPort $port
foreach ($listener in $listeners) {
    if ($listener.OwningProcess) {
        $currentPid = [int]$listener.OwningProcess
        $seenAncestors = @{}
        $listenerChain = @()
        while ($currentPid -gt 0 -and -not $seenAncestors.ContainsKey($currentPid)) {
            $seenAncestors[$currentPid] = $true
            $pids += $currentPid
            $listenerChain += $currentPid
            $process = Get-CimInstance Win32_Process -Filter "ProcessId=$currentPid" -ErrorAction SilentlyContinue
            if (-not $process) {
                break
            }
            $currentPid = [int]$process.ParentProcessId
        }
        for ($index = $listenerChain.Count - 1; $index -ge 0; $index--) {
            $chainPid = [int]$listenerChain[$index]
            if ($chainPid -gt 0 -and $chainPid -ne $PID) {
                Stop-Process -Id $chainPid -Force -ErrorAction SilentlyContinue
            }
        }
    }
}

$processes = Get-CimInstance Win32_Process
foreach ($process in $processes) {
    $command = [string]$process.CommandLine
    if (
        $process.Name -eq 'node.exe' -and
        $command -match 'backend_admin' -and
        $command -match 'nodemon|ts-node|server\.ts'
    ) {
        $pids += [int]$process.ProcessId
    }
}

$uniquePids = $pids | Sort-Object -Unique
foreach ($pid in $uniquePids) {
    if ($pid -gt 0 -and $pid -ne $PID) {
        Stop-Process -Id $pid -Force -ErrorAction SilentlyContinue
    }
}

$deadline = (Get-Date).AddSeconds(5)
while ((Get-Date) -lt $deadline) {
    $remaining = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
    if (-not $remaining) {
        break
    }
    Start-Sleep -Milliseconds 200
}
