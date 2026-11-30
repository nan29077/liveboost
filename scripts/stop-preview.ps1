param([switch]$ForToggle)

$ErrorActionPreference = 'Stop'
$previewPort = 3095
$projectRoot = Split-Path -Parent $PSScriptRoot
$projectPath = $projectRoot.Replace('/', '\') + '\'

function Get-PreviewListenerIds {
    $connections = & "$env:SystemRoot\System32\netstat.exe" -ano
    if ($LASTEXITCODE -ne 0) { throw '포트 사용 상태를 확인할 수 없어요.' }
    foreach ($line in $connections) {
        # Listening sockets have no peer. Ignore connections left in TIME_WAIT after shutdown.
        if ($line -match "^\s*TCP\s+\S+:${previewPort}\s+(?:0\.0\.0\.0:0|\[::\]:0)\s+\S+\s+([1-9][0-9]*)\s*$") {
            [int]$Matches[1]
        }
    }
}

function Test-ProjectNodePath($process) {
    $command = ([string]$process.CommandLine).Replace('/', '\')
    $command.IndexOf($projectPath, [StringComparison]::OrdinalIgnoreCase) -ge 0
}

try {
    $listenerIds = @(Get-PreviewListenerIds | Select-Object -Unique)
    $nodes = @(Get-CimInstance -ClassName Win32_Process -Filter "Name='node.exe'")
    $previewRoots = @($nodes | Where-Object {
        (Test-ProjectNodePath $_) -and
        $_.CommandLine -match '[\\/]next[\\/]dist[\\/]bin[\\/]next"?\s+(dev|start)\b' -and
        $_.CommandLine -match "(?:^|\s)(?:--port|-p)(?:=|\s+)${previewPort}(?=\s|$)"
    })
    $processes = @($previewRoots)

    foreach ($listenerId in $listenerIds) {
        $listener = $nodes | Where-Object ProcessId -eq $listenerId | Select-Object -First 1
        if (!$listener) { throw "다른 프로그램이 ${previewPort} 포트를 사용 중이에요." }
        $owner = $listener
        while ($owner -and $owner.ProcessId -notin $previewRoots.ProcessId) {
            $parentId = $owner.ParentProcessId
            $parent = $nodes | Where-Object ProcessId -eq $parentId | Select-Object -First 1
            if (!$parent -or $parent.CreationDate -gt $owner.CreationDate) {
                $owner = $null
                break
            }
            $owner = $parent
        }
        if ($owner) { continue }
        if ((Test-ProjectNodePath $listener) -and $listener.CommandLine -match '[\\/]next[\\/]dist[\\/]server[\\/]lib[\\/]start-server\.js\b') {
            $processes += $listener
            continue
        }
        throw "다른 프로그램이 ${previewPort} 포트를 사용 중이에요."
    }

    if (!$processes.Count) {
        if ($ForToggle) { exit 2 }
        Write-Host '실행 중인 라이브부스트 미리보기 서버가 없어요.'
        exit 0
    }

    foreach ($previewProcess in $processes) {
        $current = Get-CimInstance -ClassName Win32_Process -Filter "ProcessId=$($previewProcess.ProcessId)"
        if (!$current -or $current.CreationDate -ne $previewProcess.CreationDate) { continue }
        & "$env:SystemRoot\System32\taskkill.exe" /PID $current.ProcessId /T /F | Out-Null
        if ($LASTEXITCODE -ne 0 -and (Get-Process -Id $current.ProcessId -ErrorAction SilentlyContinue)) {
            throw "미리보기 프로세스 $($current.ProcessId)를 종료할 수 없어요."
        }
    }

    for ($attempt = 0; $attempt -lt 10; $attempt++) {
        if (!@(Get-PreviewListenerIds).Count) {
            Write-Host "라이브부스트 미리보기 서버(${previewPort})를 종료했어요."
            exit 0
        }
        Start-Sleep -Milliseconds 200
    }
    throw "종료 요청 후에도 ${previewPort} 포트가 열려 있어요."
} catch {
    Write-Host "[오류] $($_.Exception.Message)"
    exit 1
}
