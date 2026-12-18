param(
    [string]$SshHost = 'coin',
    [string]$RemoteDir = '/home/ubuntu/dongne/playback/national',
    [string]$LocalDir = '',
    [string]$VerifyBaseUrl = 'https://api.dongne.town/api/v1/map/playback/national',
    [switch]$SkipVerify
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $LocalDir) {
    $LocalDir = Join-Path $root 'data\playback\national'
}

$regions = @(
    'seoul', 'busan', 'daegu', 'incheon', 'jeonnamgwangju', 'daejeon', 'ulsan', 'sejong',
    'gyeonggi', 'gangwon', 'chungbuk', 'chungnam', 'jeonbuk', 'gyeongbuk', 'gyeongnam', 'jeju'
)

$items = @()
foreach ($r in $regions) {
    $dir = Join-Path $LocalDir $r
    $manifestPath = Join-Path $dir 'manifest.json'
    if (-not (Test-Path -LiteralPath $manifestPath)) {
        throw "Missing manifest: $manifestPath"
    }
    $raw = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8
    if ($raw -notmatch '"version":"([a-f0-9]{16})"') {
        throw "Could not parse version from $manifestPath"
    }
    $version = $Matches[1]
    if ($raw -notmatch '"count":(\d+)') {
        throw "Could not parse count from $manifestPath"
    }
    $expectedBytes = [int64]$Matches[1] * 16
    $binPath = Join-Path $dir "events-$version.bin"
    if (-not (Test-Path -LiteralPath $binPath)) {
        throw "Missing binary: $binPath"
    }
    $actualBytes = (Get-Item -LiteralPath $binPath).Length
    if ($actualBytes -ne $expectedBytes) {
        throw "Size mismatch for $binPath (actual=$actualBytes, expected=$expectedBytes)"
    }
    $items += [PSCustomObject]@{
        Region       = $r
        Version      = $version
        ManifestPath = $manifestPath
        BinPath      = $binPath
        Bytes        = $actualBytes
    }
}

$totalMB = [math]::Round((($items | Measure-Object -Property Bytes -Sum).Sum / 1MB), 2)
Write-Host "Validated $($items.Count) regions locally (total ${totalMB} MB). Syncing to ${SshHost}:${RemoteDir}..."

$sshOpts = @('-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=15')
$remoteSubdirs = ($regions | ForEach-Object { "$RemoteDir/$_" }) -join ' '
& ssh @sshOpts $SshHost "mkdir -p $remoteSubdirs"
if ($LASTEXITCODE -ne 0) { throw "Failed to prepare remote directories on $SshHost" }

foreach ($item in $items) {
    $r = $item.Region
    $ver = $item.Version
    $remoteBin = "$RemoteDir/$r/events-$ver.bin"
    $remoteBinTmp = "$remoteBin.tmp"
    $remoteManifest = "$RemoteDir/$r/manifest.json"
    $remoteManifestTmp = "$remoteManifest.tmp"

    $sizeMB = [math]::Round($item.Bytes / 1MB, 2)
    Write-Host "[$r] Uploading events-$ver.bin (${sizeMB} MB) and manifest.json..."

    & scp @sshOpts $item.BinPath "${SshHost}:${remoteBinTmp}"
    if ($LASTEXITCODE -ne 0) { throw "Failed to upload binary for $r" }

    & scp @sshOpts $item.ManifestPath "${SshHost}:${remoteManifestTmp}"
    if ($LASTEXITCODE -ne 0) { throw "Failed to upload manifest for $r" }

    & ssh @sshOpts $SshHost "chmod 644 '$remoteBinTmp' '$remoteManifestTmp' && mv -f '$remoteBinTmp' '$remoteBin' && mv -f '$remoteManifestTmp' '$remoteManifest'"
    if ($LASTEXITCODE -ne 0) { throw "Failed to atomically publish $r on $SshHost" }
}

$parentDir = $RemoteDir.Substring(0, $RemoteDir.LastIndexOf('/'))
& ssh @sshOpts $SshHost "chmod a+rX '$parentDir' && chmod -R a+rX '$RemoteDir'"
if ($LASTEXITCODE -ne 0) { throw "Failed to apply read permissions on $SshHost" }

Write-Host 'Upload complete.'

if (-not $SkipVerify) {
    Write-Host "Verifying published manifests at $VerifyBaseUrl..."
    foreach ($item in $items) {
        $url = "$VerifyBaseUrl/$($item.Region)/manifest.json"
        $resp = & curl.exe -fsS --max-time 15 $url
        if ($LASTEXITCODE -ne 0) { throw "Verification request failed: $url" }
        if ($resp -notmatch '"version":"([a-f0-9]{16})"') {
            throw "Unexpected manifest response for $($item.Region)"
        }
        $liveVer = $Matches[1]
        if ($liveVer -ne $item.Version) {
            throw "Version mismatch for $($item.Region): live=$liveVer expected=$($item.Version)"
        }
    }
    Write-Host "All $($items.Count) regions verified live."
}
