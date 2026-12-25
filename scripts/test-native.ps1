$ErrorActionPreference = 'Stop'
$helper = (Resolve-Path 'native/AudioBridge/publish/AudioBridge.exe').Path
$root = Join-Path ([IO.Path]::GetTempPath()) ('screenmir-test-' + [Guid]::NewGuid())
New-Item $root -ItemType Directory | Out-Null
function New-TestZip($file,$entry) {
    $archive = [IO.Compression.ZipFile]::Open($file,[IO.Compression.ZipArchiveMode]::Create)
    try {
        $item = $archive.CreateEntry($entry)
        $writer = [IO.StreamWriter]::new($item.Open())
        try { $writer.Write('test') } finally { $writer.Dispose() }
    } finally { $archive.Dispose() }
}
try {
    $good = Join-Path $root 'good.zip'
    $bad = Join-Path $root 'bad.zip'
    $out = Join-Path $root 'out'
    $badOut = Join-Path $root 'bad-out'
    New-Item $out,$badOut -ItemType Directory | Out-Null
    New-TestZip $good 'engine/fixture.txt'
    New-TestZip $bad '../escape.txt'
    & $helper extract $good $out
    if ($LASTEXITCODE -ne 0 -or (Get-Content (Join-Path $out 'engine/fixture.txt')) -ne 'test') { throw 'Valid archive failed' }
    & $helper extract $bad $badOut
    if ($LASTEXITCODE -eq 0 -or (Test-Path (Join-Path $root 'escape.txt'))) { throw 'Path traversal not rejected' }
    $sample = & $helper meter-once | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $sample.event -ne 'meter' -or $sample.available -isnot [bool]) { throw 'Meter output invalid' }
    $endpoints = & $helper endpoints | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0) { throw 'Playback output enumeration failed' }
    foreach ($endpoint in @($endpoints)) {
        if ($null -ne $endpoint -and (-not $endpoint.id -or -not $endpoint.name)) { throw 'Invalid playback endpoint' }
    }
    $usb = & $helper ios-probe | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $null -eq $usb.count -or $usb.count -lt 0) { throw 'USB probe failed' }
    $fake = Join-Path $root 'iPhoneMirror.exe'
    $connection = & $helper ios-api 17890 $fake | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $connection.ready -ne $false -or $connection.key) { throw 'Unverified API connection must not return credentials' }
    $fixture = Join-Path $root 'fixture'
    dotnet publish test/fixtures/DriverProtocolFixture/DriverProtocolFixture.csproj -c Release -r win-x64 --self-contained false -o $fixture
    if ($LASTEXITCODE -ne 0) { throw 'Driver protocol fixture build failed' }
    $driver = Join-Path $fixture 'iPhoneMirror.Driver.exe'
    $statuses = @(& $helper ios-driver $driver diagnose 'unused' | ForEach-Object { $_ | ConvertFrom-Json })
    if ($LASTEXITCODE -ne 0 -or $statuses[-1].Stage -ne 'Result' -or -not $statuses[-1].Environment.AppleReady) { throw 'Headless driver readiness protocol failed' }
    $prepare = @(& $helper ios-driver $driver prepare 'TEST123' | ForEach-Object { $_ | ConvertFrom-Json })
    if ($LASTEXITCODE -ne 0 -or $prepare[-1].Stage -ne 'Replug') { throw 'Headless driver preparation protocol failed' }
    Write-Host 'Current-user driver protocol passed with non-mutating fixture.'
    Write-Host 'Windows USB detection and loopback credential guard passed.'
    Write-Host 'Native archive extraction, traversal rejection, and audio meter schema and endpoint enumeration passed.'
} finally { Remove-Item $root -Recurse -Force }
