$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (!(Test-Path '_upstream/.git')) {
    git clone --no-checkout --filter=blob:none https://github.com/RayrenSX/iPhoneMirror.git _upstream
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    git -C _upstream checkout --detach 032c7bfd896c473fbdfbae685cf115563e80a70a
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
./scripts/build-integrated-capture.ps1
dotnet publish native/AudioBridge/AudioBridge.csproj -c Release -r win-x64 --self-contained true -o native/AudioBridge/publish
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if (Test-Path package-lock.json) { npm ci } else { npm install }
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm test
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run check
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$env:CSC_IDENTITY_AUTO_DISCOVERY='false'
npm run dist
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Get-ChildItem dist -Filter 'ScreenMir-*.exe' -File | ForEach-Object { Get-FileHash $_.FullName -Algorithm SHA256 }
