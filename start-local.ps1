param(
    [switch] $Stop
)

$ErrorActionPreference = 'Stop'
$appUrl = 'http://127.0.0.1:4600'

function Test-AppHealth {
    try {
        $health = Invoke-RestMethod -Uri "$appUrl/health" -TimeoutSec 2
        return $health.app -eq 'digital-content-poc' -and $health.status -eq 'ok'
    } catch {
        return $false
    }
}

function Find-NodeDirectory {
    $nodeCommands = Get-Command node.exe -CommandType Application -All -ErrorAction SilentlyContinue
    foreach ($command in $nodeCommands) {
        $directory = Split-Path -Parent $command.Source
        $nodeVersion = & $command.Source --version
        $npmExists = Test-Path -LiteralPath (Join-Path $directory 'npm.cmd') -PathType Leaf
        if ($LASTEXITCODE -eq 0 -and $nodeVersion -match '^v([0-9]+)\.' -and [int]$Matches[1] -ge 24 -and $npmExists) {
            return $directory
        }
    }
}

if ($Stop) {
    if (-not (Test-AppHealth)) {
        Write-Host 'The digital-content-poc server was not found on port 4600.'
        return
    }
    $listener = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 4600 -State Listen
    $serverProcess = Get-Process -Id $listener.OwningProcess
    if ($serverProcess.ProcessName -ne 'node') {
        throw 'The process on port 4600 was not started with Node.js.'
    }
    Stop-Process -InputObject $serverProcess
    if (-not $serverProcess.WaitForExit(5000)) {
        throw 'The server has not stopped yet. Wait a moment before starting it again.'
    }
    Write-Host 'The digital-content-poc server has stopped.'
    return
}

$envFile = Join-Path $PSScriptRoot '.env'
if (-not (Test-Path -LiteralPath $envFile)) {
    try {
        [IO.File]::Copy((Join-Path $PSScriptRoot '.env.example'), $envFile, $false)
        Write-Host 'Created .env. See README.md for Toss Payments test keys.'
    } catch [IO.IOException] {
        if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) { throw }
    }
}

if (Test-AppHealth) {
    Write-Host "Already running. Open $appUrl/"
    return
}

$nodeDirectory = Find-NodeDirectory
if (-not $nodeDirectory) {
    if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) {
        throw 'Install Node.js 24 LTS or newer from https://nodejs.org/ and run this script again.'
    }
    & winget.exe install --id OpenJS.NodeJS.LTS --exact --accept-package-agreements --accept-source-agreements
    $env:Path = @(
        $env:Path
        [Environment]::GetEnvironmentVariable('Path', 'Machine')
        [Environment]::GetEnvironmentVariable('Path', 'User')
    ) -join ';'
    $nodeDirectory = Find-NodeDirectory
    if (-not $nodeDirectory) {
        throw 'Node.js 24 LTS and npm were not found. Check the winget output, open a new PowerShell window, and run this script again.'
    }
}

if (Get-NetTCPConnection -LocalPort 4600 -State Listen -ErrorAction SilentlyContinue) {
    # A second setup invocation may have started the same app during Node detection.
    if (Test-AppHealth) {
        Write-Host "Already running. Open $appUrl/"
        return
    }
    throw 'Another service is using port 4600. Stop it or ask the instructor before trying again.'
}

$originalPath = $env:Path
$originalPort = $env:PORT
try {
    $env:Path = "$nodeDirectory;$originalPath"
    $env:PORT = '4600'
    $launch = @{
        FilePath = $env:ComSpec
        ArgumentList = '/d', '/c', 'npm.cmd start'
        WorkingDirectory = $PSScriptRoot
        WindowStyle = 'Hidden'
        PassThru = $true
    }
    $server = Start-Process @launch
} finally {
    $env:Path = $originalPath
    $env:PORT = $originalPort
}

$deadline = [DateTime]::UtcNow.AddSeconds(20)
do {
    if (Test-AppHealth) {
        Write-Host "Ready. Open $appUrl/"
        return
    }
    if ($server.HasExited) { break }
    Start-Sleep -Milliseconds 300
} while ([DateTime]::UtcNow -lt $deadline)

throw 'The server did not become ready on port 4600. Run npm.cmd start in this folder to see the startup error.'
