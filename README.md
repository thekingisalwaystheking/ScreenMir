# ScreenMir Studio

**Free, local-first mobile-game streaming for Windows.** No account, cloud relay, watermark, subscription or paid quality cap. Windows 10 2004+ / Windows 11 x64. Development release; hardware compatibility is not yet certified.

ScreenMir is a new streaming workspace integrating proven open-source native mirroring engines rather than implementing a fragile video protocol from scratch. The app's original interface, device/session orchestration, Bluetooth audio bridge, capture presets and BGMI validation workflow are maintained here.

## Workspace preview

These screenshots show the actual renderer in disconnected development-preview mode, not captured gameplay.

![ScreenMir Studio](docs/images/studio.webp)

![Audio compatibility lab](docs/images/audio-lab.webp)

## Features and implementation status

| Feature | Status in v0.2.0 |
|---|---|
| iPhone/iPad USB and AirPlay | Adapter to official Mirract v1.8.5 local API; Windows/device testing pending |
| Android USB and ADB-network mirroring | scrcpy adapter; Windows/device testing pending |
| Game audio and PC headphone monitoring | Native engine playback and live Windows WASAPI endpoint/session peak meter; verify route with real phone |
| Verified engine installation | Download pinned official releases inside Setup, SHA-256 check, safe local extraction |
| Session recovery | Automatic device discovery, native process readiness deadlines and disconnect state |
| BGMI in-game mic + team audio | Dedicated manual full-duplex compatibility checks; not a guaranteed result |
| Hybrid USB video + Bluetooth audio | Windows AudioPlaybackConnection (A2DP) helper; hardware testing pending |
| OBS output | Native detached capture window and optional local video-only window preview; OBS handles streaming independently |
| Android presets | 1920 / 2560 / 3840 maximum long-edge; 60/120 FPS caps; actual rate/size depend on device |
| iOS capture settings | Configure in Mirract; API does not expose those options |
| Snapshot | iOS on-demand PNG via native API; never a substitute for live video |
| Virtual camera, native replay, direct GPU texture integration | Planned, not advertised as implemented |

**Important:** ScreenMir is not a rebranded copy of any commercial product. It controls separately installed, credited open-source engines. Native mirroring still runs in their independent windows. Optionally select that window to see a local live monitor in ScreenMir; this adds no cloud traffic but may cost additional GPU/CPU resources. The iOS API does not provide a stop-capture endpoint in v1.8.5; Detach only disconnects ScreenMir's monitoring. Stop capture in Mirract itself.

## Download

Open **Releases** for the persistent versioned installer, portable EXE and SHA-256 checksums. For a recent successful GitHub Actions run, **Actions → Windows build and verification → latest successful run → Artifacts → screenmir-windows-x64** also provides a short-lived ZIP. The main-branch workflow attempts to publish a versioned development pre-release (unless that version already exists). Temporary build artifacts are retained for seven days; private repositories are subject to GitHub Actions usage limits.

If the **release** job reports HTTP 403 while the **windows** job succeeds, the installer and portable EXE were still built and uploaded. Download the artifact from that run. GitHub is denying release creation; check the repository’s Actions workflow permissions and release/tag restrictions, then rerun only the failed release job. No rebuild is necessary. Until a build succeeds, there is no verified EXE.

The executable is unsigned; SmartScreen may identify it as an unknown publisher. Do not bypass unexpected warnings or install unverified builds. Verify hashes against the build output. The app does not silently install drivers, request elevation, or change firewall rules.

## Windows setup

1. In ScreenMir Setup choose Install Mirract 1.8.5 (official 319 MB portable package, SHA-256 checked), or manually download [Mirract v1.8.5](https://github.com/RayrenSX/iPhoneMirror/releases/tag/v1.8.5) from its official GitHub release. Install it or extract its entire portable directory; select iPhoneMirror.exe and launch it through ScreenMir.
2. Plug in an unlocked iPhone/iPad; select Trust This Computer and follow Mirract's own driver setup and device binding. Do not replace Apple's parent USB driver manually.
3. In Mirract, click the About version label five times to open Developer tools. Enable Automation API, apply port (default 17890), and copy its key. ScreenMir holds the key in memory only and makes requests exclusively to 127.0.0.1. Open ScreenMir → Setup, enter the port/key, and Connect local API. Select device in Studio and Open capture to open a detached native preview.
4. For Android, select Install scrcpy 5.2 in Setup, or use the official [scrcpy Windows ZIP](https://github.com/Genymobile/scrcpy/releases). Extract all files, enable USB debugging on your Android, authorize the PC, then select scrcpy.exe under Setup if using a manual installation and refresh. Audio forwarding requires compatible Android/OS and app behavior.
5. Install [OBS Studio](https://obsproject.com/download). Use Window Capture on the detached native window (not the ScreenMir monitoring window). For USB/native audio, select the engine executable as an application audio source, or desktop audio as appropriate. For Bluetooth, capture the playback device through Desktop Audio and avoid duplicate engine audio. Use an independent PC mic for OBS commentary unless a phone microphone route has been explicitly verified.

## BGMI voice-chat validation

The issue we are investigating is game and teammate sound falling out of the mirrored output when activating the phone's in-game microphone. USB video alone does not guarantee the iOS audio route. On Windows in Audio Lab:

- Start the live playback meter in Audio Lab. It reports numbers from the Windows default multimedia output and matching native application audio sessions (if exposed). A nonzero meter is not proof that voice chat works.
- USB first. Wear headphones attached to the PC, speak to a teammate through the phone mic, then confirm that their audio and game audio remain in your PC headphones and the OBS recording.
- Hybrid fallback: pair the phone in Windows Bluetooth Settings, then open the experimental Bluetooth receiver with the paired source. The bridge uses Microsoft's Windows A2DP sink API. Select the actual audio output route on the phone and disable duplicate native mirroring audio when necessary; Bluetooth adds latency and must be measured. It is not a full-duplex microphone transport and does not promise game voice chat compatibility.
- Run each of the seven independent checks. Export a JSON report with no private device IDs, credentials or screenshots.

See [hardware test plan](docs/HARDWARE-TESTS.md). Never expect screen mirroring to bypass protected video or app audio restrictions.

## Build and development

Prerequisites on Windows: Node.js 24, .NET 8 SDK, Windows 10 build 19041 or newer, internet for dependency restore.

```powershell
./scripts/build-windows.ps1
```

Output: `dist/ScreenMir-Setup-0.2.0-x64.exe` and `dist/ScreenMir-Portable-0.2.0-x64.exe` after a successful build.

To develop: publish the AudioBridge (see the build script), run `npm install`, then `npm start`. Run `npm test` and `npm run check` without installing dependencies; `npm run test:ui` uses Playwright Chromium after dependency installation; tests use Node's built-in test runner and mock the documented local iOS API and process lifecycle. The Windows build also runs `npm run test:desktop` to launch Electron and verify real IPC. Physical-device tests remain a separate gate.

## Architecture

- **Renderer**: original dark/light studio interface, accessible controls, no network or Node privileges, no mock live metrics.
- **Main process**: validated, explicit IPC commands; process supervision; local state; session-only API secret; user-approved file chooser and external links.
- **iOS adapter**: localhost authenticated Mirract API (device enumeration, capture preparation without remote control, capture status, detached window, snapshot).
- **Android adapter**: official ADB discovery, explicit serial, validated profile, scrcpy process and real FPS/texture observations.
- **AudioBridge**: independent Windows native .NET helper wrapping AudioPlaybackConnection, NAudio WASAPI playback-level readings and validated ZIP extraction. No audio samples are saved by the meter.
- **Diagnostics**: structured manual acceptance evidence, no fake performance claims or automatic "pass".

See [architecture](docs/ARCHITECTURE.md) and [third-party notices](NOTICE.md). GPL-3.0-only; all respective third-party author credits and licenses preserved.
