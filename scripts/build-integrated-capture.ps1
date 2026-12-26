# SPDX-License-Identifier: GPL-3.0-only
# Builds the pinned, licensed native libraries, not the upstream desktop app.
param([string]$Upstream = "_upstream")
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$up = (Resolve-Path $Upstream).Path
$expected = '032c7bfd896c473fbdfbae685cf115563e80a70a'
if ((git -C $up rev-parse HEAD).Trim() -ne $expected) { throw 'Capture source revision mismatch' }
function Checked { param([scriptblock]$Command) & $Command; if ($LASTEXITCODE -ne 0) { throw "Native build command failed: $Command" } }
function ReplaceExact([string]$File,[string]$Old,[string]$New) {
  $value = [IO.File]::ReadAllText($File).Replace("`r`n", "`n")
  $Old = $Old.Replace("`r`n", "`n"); $New = $New.Replace("`r`n", "`n")
  if ([regex]::Matches($value,[regex]::Escape($New)).Count -eq 1) { return }
  if ([regex]::Matches($value,[regex]::Escape($Old)).Count -ne 1) { throw "Patch anchor mismatch: $File" }
  [IO.File]::WriteAllText($File,$value.Replace($Old,$New),[Text.UTF8Encoding]::new($false))
}
. (Join-Path $PSScriptRoot 'patch-preview.ps1')
$build = Join-Path $root 'native/ios-build'
$dest = Join-Path $root 'native/CaptureHost/publish'
$wireless = Join-Path $dest 'Wireless'
$driver = Join-Path $dest 'Driver'
$licenses = Join-Path $dest 'licenses'
foreach ($p in @($dest,$wireless,$driver,$licenses)) { New-Item -ItemType Directory -Path $p -Force | Out-Null }
Checked { cmake -S $up -B $build -A x64 -DIPHONEMIRROR_BUILD_TESTS=OFF -DIPHONEMIRROR_BUILD_DANGEROUS_USB_TOOLS=OFF }
Checked { cmake --build $build --config Release --target iPhoneMirror.Core iPhoneMirror.UsbConfigurationSwitch iPhoneMirror.WirelessHost --parallel 4 }
Checked { dotnet publish (Join-Path $root 'native/CaptureHost/CaptureHost.csproj') -c Release -r win-x64 --self-contained true -o $dest }
foreach($n in @('iPhoneMirror.Core.dll','iPhoneMirror.UsbConfigurationSwitch.exe','libusb-1.0.dll')) {
  Copy-Item -LiteralPath (Join-Path $build "src/Core/Release/$n") -Destination $dest -Force
}
Copy-Item -LiteralPath (Join-Path $up 'src/DriverInstaller/Assets/libusb-win32-1.2.6.0/amd64/libusb0.dll') -Destination $dest -Force
foreach($n in @('iPhoneMirror.WirelessHost.exe','dnssd.dll','airplay2dll.dll','avcodec-58.dll','avutil-56.dll','swresample-3.dll','swscale-5.dll')) {
  Copy-Item -LiteralPath (Join-Path $build "src/WirelessHost/Release/$n") -Destination $wireless -Force
}
# No upstream desktop UI is launched, even when the helper is opened manually.
# Preserve the original driver publisher, signed payload and notices.
$hostFile = Join-Path $up 'src/DriverInstaller/Services/FirstRunDriverHost.cs'
ReplaceExact $hostFile '("inspect" or "prepare" or "scan" or "diagnose")' '("inspect" or "prepare" or "repair" or "scan" or "diagnose")'
ReplaceExact $hostFile 'var ownsGate = args[2] == "prepare";' 'var ownsGate = args[2] is "prepare" or "repair";'
ReplaceExact $hostFile 'if (!DriverOperationSafety.IsFilterReady(device, stack))' 'if (args[2] == "repair" || !DriverOperationSafety.IsFilterReady(device, stack))'
ReplaceExact (Join-Path $up 'src/DriverInstaller/App.xaml.cs') 'window.Show();' 'Shutdown(2); // ScreenMir provides the driver UI.'
Copy-Item (Join-Path $root 'assets/icon.ico') (Join-Path $up 'src/App/Assets/mirract.ico') -Force
Copy-Item (Join-Path $root 'assets/icon.png') (Join-Path $up 'src/App/Assets/mirract.png') -Force
Checked { dotnet publish (Join-Path $up 'src/DriverInstaller/iPhoneMirror.DriverInstaller.csproj') -c Release -r win-x64 --self-contained true -o $driver }
if (!(Test-Path (Join-Path $driver 'iPhoneMirror.Driver.exe'))) { throw 'Headless driver component missing' }
& (Join-Path $up 'scripts/prepare_vc_runtime.ps1') -DestinationDirectory $dest -AdditionalDestinationDirectories @($wireless)
Copy-Item (Join-Path $up 'LICENSE') (Join-Path $licenses 'native-core-GPL-3.0.txt')
Copy-Item (Join-Path $up 'THIRD_PARTY_NOTICES.md') (Join-Path $licenses 'native-core-notices.md')
Copy-Item (Join-Path $up 'third_party/libusb/COPYING') (Join-Path $licenses 'libusb-LGPL.txt')
$lu = Join-Path $licenses 'libusb-win32'; New-Item -ItemType Directory -Path $lu -Force | Out-Null
Get-ChildItem (Join-Path $up 'src/DriverInstaller/Assets/libusb-win32-1.2.6.0') -File | Copy-Item -Destination $lu
$air = Join-Path $licenses 'airplay'; New-Item -ItemType Directory -Path $air -Force | Out-Null
Get-ChildItem (Join-Path $up 'third_party/airplay-server') -File | Copy-Item -Destination $air
Copy-Item (Join-Path $root 'NOTICE.md') (Join-Path $licenses 'ScreenMir-NOTICE.md')
# Include the precise source reconstruction recipe for the integrated binaries.
Copy-Item $PSCommandPath (Join-Path $licenses 'build-integrated-capture.ps1')
Copy-Item (Join-Path $PSScriptRoot 'patch-preview.ps1') (Join-Path $licenses 'patch-preview.ps1')
Set-Content (Join-Path $licenses 'source-revision.txt') "https://github.com/RayrenSX/iPhoneMirror/tree/$expected"
$android = Join-Path $root 'native/android'
$temp = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { [IO.Path]::GetTempPath() }
$zip = Join-Path $temp 'screenmir-android-v5.2.zip'
$unpack = Join-Path $temp 'screenmir-android-v5.2'
Invoke-WebRequest -Uri 'https://github.com/Genymobile/scrcpy/releases/download/v5.2/scrcpy-win64-v5.2.zip' -OutFile $zip
if ((Get-Item $zip).Length -ne 11573683 -or (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower() -ne 'f5f70ed1f7fa09577f1b6d79743623bfd52f325c5e4d3c37eec6771d8234e0fa') { throw 'Android package hash verification failed' }
Expand-Archive -LiteralPath $zip -DestinationPath $unpack -Force
$exe = @(Get-ChildItem $unpack -Recurse -File -Filter 'scrcpy.exe')
if ($exe.Count -ne 1) { throw 'Android executable not found' }
New-Item -ItemType Directory -Path $android -Force | Out-Null
Copy-Item (Join-Path $exe[0].DirectoryName '*') -Destination $android -Recurse -Force
$test = & (Join-Path $dest 'ScreenMir.Capture.exe') --self-test | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $test.abi -ne 18 -or -not $test.initialized -or -not $test.viewport) { throw 'Native capture DLL initialization/ABI check failed' }
Write-Host 'Integrated native capture, driver helper and Android distribution staged successfully.'
