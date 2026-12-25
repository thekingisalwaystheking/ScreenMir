<div align="center">

<img src="assets/icon.png" alt="ScreenMir logo" width="96" />

# ScreenMir Studio

**Your phone. Your stream. No watermark.**

A free, local-first Windows workspace for bringing iPhone and Android gameplay to your PC and OBS.

[**Download ScreenMir v0.3.2**](https://github.com/thekingisalwaystheking/ScreenMir/releases/tag/v0.3.2) · [Quick start](#quick-start) · [Compatibility](#connection-and-feature-compatibility) · [Contribute](CONTRIBUTING.md)

Windows 10 2004+ / Windows 11 · x64 · GPL-3.0-only · Development prerelease

[![ScreenMir Studio capture workspace in its disconnected state](docs/images/studio.webp)](docs/images/studio.webp)

</div>

> **Development release:** Windows builds run automated IPC, core logic, renderer, archive extraction, audio-meter and packaging checks before publishing. Physical phone capture, latency, audio quality and BGMI voice chat are still awaiting hardware validation. No account, subscription, paid quality cap or cloud media relay is required by ScreenMir.

## Download

| Windows x64 | File | Package |
| :--- | :--- | ---: |
| **Installer** — recommended | [ScreenMir-Setup-0.3.2-x64.exe](https://github.com/thekingisalwaystheking/ScreenMir/releases/download/v0.3.2/ScreenMir-Setup-0.3.2-x64.exe) | x64 |
| **Portable** — launch without installing ScreenMir | [ScreenMir-Portable-0.3.2-x64.exe](https://github.com/thekingisalwaystheking/ScreenMir/releases/download/v0.3.2/ScreenMir-Portable-0.3.2-x64.exe) | x64 |
| **Verification** | [SHA256SUMS.txt](https://github.com/thekingisalwaystheking/ScreenMir/releases/download/v0.3.2/SHA256SUMS.txt) | — |

[Release notes](https://github.com/thekingisalwaystheking/ScreenMir/releases/tag/v0.3.2) · [Windows build and verification](https://github.com/thekingisalwaystheking/ScreenMir/actions/workflows/windows.yml)

Both downloads use the same application source. The portable executable still needs the native mirroring engines and any device drivers required by those engines. The iPhone capture component is automatically downloaded once after a USB device is detected (approximately 319 MB), with SHA-256 verification. Android components can be prepared on request.

The EXEs are currently unsigned. Windows may identify them as an unknown publisher. Verify the published hashes, do not bypass unexplained security warnings, and only install software from sources you trust. Example checksum verification:

```powershell
Get-FileHash .\ScreenMir-Setup-0.3.2-x64.exe -Algorithm SHA256
```

## Designed for mobile creators

- **Capture workspace:** discover devices, start a selected native capture window, see confirmed capture state, and optionally monitor that window locally.
- **Android quality presets:** six presets from 30 to 120 FPS, explicit zero added video buffering, configurable audio codec, bitrate and target buffering.
- **Audio lab:** monitor actual default Windows output levels and identifiable native engine sessions, connect an experimental Bluetooth audio receiver, and record compatibility results and compare the native or selected output peak levels with the game microphone off and on.
- **Performance mode:** native-only playback is the default; the optional secondary screen capture is opt-in.
- **Benchmark:** private-network timing target, optional tone/flash sync check, user-supplied latency samples, median/p95 and local evidence reports.
- **Automatic iPhone USB detection:** Windows physical USB enumeration, verified one-time capture component preparation, authenticated loopback connection, and actionable driver/trust status.
- **OBS-ready workflow:** share the clean native window alongside application or desktop audio; stream/record independently using OBS.
- **Local by design:** no ScreenMir account, advertising, telemetry service, watermark or subscription. Internet is needed for downloads and optional online streaming through external services.

### A closer look

All five images are screenshots of the **v0.3.0 renderer** in its disconnected state. They are UI previews, not fabricated gameplay, achieved resolutions or measured performance.

| Audio lab | Engine setup |
| :---: | :---: |
| [![Audio lab with live playback meter and seven voice-chat compatibility checks](docs/images/audio-lab.webp)](docs/images/audio-lab.webp) | [![Setup with verified iPhone and Android engine installation options](docs/images/setup.webp)](docs/images/setup.webp) |
| Inspect audio routing and validate voice chat | Install and configure native mirroring engines |

<details>
<summary><strong>Light theme</strong> — view the alternate workspace appearance</summary>

[![Light theme capture workspace](docs/images/light.webp)](docs/images/light.webp)

</details>

<details>
<summary><strong>Benchmark</strong> — local video timing and evidence</summary>

[![Benchmark workspace](docs/images/benchmark.webp)](docs/images/benchmark.webp)

</details>

## Connection and feature compatibility

**Integrated** means the connection or feature has been implemented in software through an adapter or helper. It does **not** mean it has passed physical-device testing. **External** means set up or control it using the native engine or OBS. **Experimental** means results depend on the Windows adapter, OS, phone and application.

| Capability | iPhone / iPad | Android |
| :--- | :--- | :--- |
| USB video mirroring | Integrated via Mirract | Integrated via scrcpy / ADB |
| Local Wi-Fi video mirroring | Integrated via Mirract AirPlay; start on phone | Integrated via an already-connected wireless ADB device; pair/connect externally |
| Game/system audio on PC | Native engine playback; phone/app restrictions apply | Native audio forwarding on compatible devices (Android 11+) |
| Bluetooth video mirroring | Not supported | Not supported |
| Bluetooth audio receiver | Experimental Windows A2DP sink | Experimental Windows A2DP sink |
| Phone microphone for in-game teammates | Hardware validation required | Hardware validation required |
| OBS game/teammate audio with in-game mic enabled | Hardware validation required | Hardware validation required |
| Own voice in OBS | Independent PC microphone recommended | Independent PC microphone recommended |
| Resolution and FPS control | Configure in Mirract; engine-dependent | Six presets in ScreenMir |
| Output audio peak monitoring | Selectable Windows playback endpoint + native sessions | Selectable Windows playback endpoint + native sessions |
| Audio continuity check | Controlled mic-off/on peak sampling; manual listening required | Controlled mic-off/on peak sampling; manual listening required |
| Latency benchmark | Real user-entered source/native-window timing measurements | Real user-entered source/native-window timing measurements |
| Recording / livestream publishing | External OBS | External OBS |

ScreenMir orchestrates **separate open-source native engines**. Mirract handles iOS USB/AirPlay and audio; scrcpy handles Android video and audio. Their actual native preview window is the preferred OBS capture source. ScreenMir can display a local video-only monitor of a selected window, which may add GPU/CPU overhead. It does not implement a proprietary iOS media protocol, a Bluetooth video codec or its own live-streaming encoder.

## Capture quality

ScreenMir sets the following **Android capture limits** using scrcpy 5.2. The maximum size is the long edge, not a forced aspect ratio or guaranteed 3840×2160 output.

| Profile | Maximum long edge | FPS cap | H.264 video bitrate | Requested audio buffer |
| :--- | ---: | ---: | ---: | ---: |
| Ultra response (experimental) | 1920 px | 60 | 8 Mbps | 30 ms |
| Competitive | 1920 px | 60 | 8 Mbps | 40 ms |
| Balanced | 2560 px | 60 | 16 Mbps | 60 ms |
| High quality | 3840 px | 60 | 28 Mbps | 80 ms |
| High refresh | 2560 px | 120 | 20 Mbps | 50 ms |
| Stable 30 | 1920 px | 30 | 6 Mbps | 60 ms |

The source display, hardware encoder, cable/network, device temperature, game frame rate and decoder determine actual size, FPS and latency. No benchmark numbers are claimed.

- **Android:** choose a preset before starting capture. Measured FPS and texture size are shown when reported by scrcpy. All profiles use zero added video buffering. Audio Lab offers Opus, AAC or uncompressed PCM, 128/192/256 kbps for compressed audio, and target buffering from 30–120 ms. Playback duplication requires Android 13+ and may be restricted by apps; if the ultra-response audio target glitches, increase it.
- **iOS:** adjust available projection resolution, frame rate and decoder preferences in Mirract itself; its documented API does not expose those controls. Prefer the USB AirPlay mode, data-capable cable and native window; test alternative Demo mode if necessary. ScreenMir does not promise iPhone 2K, 4K, 60 FPS or sub-50 ms capture.
- **Final stream:** set OBS output resolution, frame rate (including 30/60 FPS), encoder and bitrate there. Upscaling an input does not create native source detail. The achievable stream quality depends on the capture and the streaming platform.

## Latency and A/V verification

The engineering target is **under 50 ms p95 wired video latency** on compatible hardware, not a guarantee. No end-to-end iPhone measurements have been recorded yet. A requested buffer of 30 or 40 ms is not end-to-end latency.

1. Use **Studio → Native-only performance mode** (default). Capture the independent native window directly in OBS rather than adding a second ScreenMir preview hop. For iPhone, use Windows Graphics Capture in OBS and the same GPU as the native engine where applicable.
2. Open **Benchmark**, select a private local network adapter and start the optional timing page. Open the displayed URL on the phone. The page is static, collects no data and expires after 15 minutes; ScreenMir does not change firewall rules. If this is not reachable, use a local millisecond timer on the phone.
3. Photograph the source phone and native mirrored window in the same frame with another camera; subtract displayed times. Enter at least 20 individual observed differences, in ms. ScreenMir computes median and nearest-rank p95. A high-speed camera improves frame timing precision. Repeat for OBS, with the same profile, hardware and cable.
4. Use the optional test tone and visual flash to examine approximate A/V alignment in an OBS recording. Browser playback timing is not a calibrated audio delay instrument; account for capture and speaker/display timing. If audio glitches, use the stable audio buffer rather than hiding dropouts to chase a lower number.

Export measurements locally and use the same method for comparable tests. See [hardware acceptance plan](docs/HARDWARE-TESTS.md).

## Quick start

### 1. iPhone or iPad (USB)

1. Open ScreenMir Studio and connect your unlocked iPhone with a data-capable USB cable.
2. ScreenMir detects normal Apple mobile USB devices independently of its native capture service, prepares the verified component once, starts the service, and connects automatically. No API key or executable selection is required for the normal flow.
3. Accept **Trust This Computer** if iOS asks. A media/photos permission prompt alone does not establish device trust. No iPhone app, configuration profile or Developer Mode is required for ordinary USB video mirroring. If Windows lacks compatible drivers, open **Setup → ScreenMir driver setup**, select the detected iPhone and click **Install recommended drivers**. Approve Windows prompts. Replug or restart only when requested.
4. Once the device is ready, click **Open capture** and select the native preview in OBS. Native-only mode avoids a second capture hop. Both Apple USB support and the capture filter must report ready. The integrated driver panel uses the approved headless driver component; optional vendor recovery and the native preview remain separate. If capture fails, Studio shows the actual available error code and pauses automatic checks. Close any previous native preview, reconnect the unlocked phone, refresh, then retry. If Trust prompts keep appearing, close ScreenMir and exit its native service from the Windows notification area, unplug, and restart Windows before trying again. Do not reinstall healthy drivers repeatedly.

If the phone is not detected, try another data-capable cable or USB port and check [Apple Devices on Windows](https://support.apple.com/en-in/108643). Advanced recovery is available in Setup. Physical iPhone testing is still required.

### 2. iPhone or iPad (Wi-Fi)

1. Prepare iPhone capture via the Connect iPhone button; if necessary use advanced recovery to configure the native AirPlay receiver.
2. Connect the Windows PC and phone to the same reachable local network. In iOS Control Center, tap **Screen Mirroring**, then select the receiver (default `Mirract AirPlay`).
3. Refresh the device list in ScreenMir and open the available capture. Follow the [Mirract wireless setup guide](https://github.com/RayrenSX/iPhoneMirror/blob/v1.8.5/docs/en/USER_GUIDE.md#wireless-airplay) if the receiver does not appear.

### 3. Android (USB or wireless ADB)

1. Open **Setup → Prepare Android capture** (official package, about 12 MB), or extract the [official Windows scrcpy ZIP](https://github.com/Genymobile/scrcpy/releases/tag/v5.2) and choose `scrcpy.exe` with `adb.exe` beside it.
2. On your Android phone, enable Developer options and USB debugging. For USB, plug in the device and approve the authorization prompt. For Wi-Fi, first set up an authorized wireless ADB connection using the [official scrcpy connection guide](https://github.com/Genymobile/scrcpy/blob/v5.2/doc/connection.md).
3. In Studio, choose Android, refresh the device list, select the authorized device, select a preset/audio policy, and open capture.

### 4. Capture in OBS Studio

Install [OBS Studio](https://obsproject.com/download). Add **Window Capture**, choose the native Mirract or ScreenMir Capture (scrcpy) window, and add **Application Audio Capture** or **Desktop Audio** as appropriate for your route. Avoid capturing the same audio twice. For commentary, add a separate microphone source. Set your streaming resolution, FPS and bitrate in OBS; perform a short local recording before going live.

## BGMI and mobile-game voice chat

**The goal:** hear both game audio and your teammates through PC headphones while continuing to speak to your team through the phone microphone. Mirror video alone does not establish that this is possible, especially when iOS changes its audio session when the in-game microphone is enabled.

ScreenMir's Audio Lab offers three iOS test routes (USB native audio, USB video + Bluetooth audio, and AirPlay) plus Android native capture. The Windows playback meter measures actual peak activity from a selected render endpoint and matching native sessions (when available), not the separate content of voice or game sounds. Session count and mute status help identify which path is active.

### Hybrid fallback: USB video + Bluetooth audio

If native USB audio is interrupted, check Mirract Projection audio output (Windows vs eligible Phone only) and the actual Windows playback endpoint first. Pair the phone in Windows Bluetooth Settings, open ScreenMir's **Audio Lab → Bluetooth receiver**, refresh paired devices and connect the source. The helper uses Windows AudioPlaybackConnection (A2DP). Select the actual output route on the phone and disable duplicate native sound as necessary. Use Desktop Audio in OBS for the Bluetooth route; do not also capture duplicated native game audio. An optional bounded reconnect can retry the same selected paired device up to three times, but it does not automatically select a phone output route.

**Bluetooth is an experimental audio-only fallback**, not a second video transport or guaranteed microphone/voice-chat path. A2DP is not a bidirectional microphone protocol; latency and game-specific device routing must be tested.

### Seven real-device checks

- [ ] Game audio is audible through the PC headphones.
- [ ] A teammate confirms that they hear the phone microphone.
- [ ] Teammate audio remains audible with the in-game microphone enabled.
- [ ] The OBS test recording contains game and team audio.
- [ ] OBS captures your commentary from the intended microphone.
- [ ] There is no duplicate sound or feedback.
- [ ] Audio stays synchronized with video.

For a controlled check, enable the meter, play known continuous audio and start the mic-off continuity probe. Mark the mic-on phase when you enable the in-game mic, then repeat. The probe reports observed low readings, unavailable samples and longest low intervals; it neither records audio nor proves packet loss. Mark each result manually and export the local report if needed. Do not mark tests as passed based only on a moving meter or visible video. See the [hardware test plan](docs/HARDWARE-TESTS.md).

## Architecture

ScreenMir keeps native media transport separate from its studio UI.

```mermaid
flowchart LR
    I[iPhone / iPad] -->|USB or AirPlay| M[Mirract]
    A[Android] -->|USB or wireless ADB| S[scrcpy]
    M --> W[Native capture window]
    S --> W
    W --> O[OBS Studio]
    M --> P[Windows audio playback]
    S --> P
    I -. Experimental Bluetooth audio .-> B[AudioBridge]
    B --> P
    P --> O
    E[ScreenMir control plane] -. Local API .-> M
    E -. Managed process .-> S
    E -. Meter and Bluetooth .-> B
    W -. Optional local preview .-> E
```

| Layer | Implementation |
| :--- | :--- |
| Studio | Electron, original HTML/CSS/JavaScript renderer, dark/light themes |
| Control plane | Validated local IPC, process supervision, explicit device selection, verified engine downloads |
| Native iOS | Mirract 1.8.5, authenticated loopback API |
| Native Android | scrcpy 5.2, ADB, H.264 capture presets |
| Windows audio | .NET 8 AudioBridge, Windows AudioPlaybackConnection, NAudio WASAPI peak metering |
| Distribution | Electron Builder, Windows installer and portable EXE, GitHub Actions, SHA-256 hashes |

For details see [architecture](docs/ARCHITECTURE.md), [security policy](SECURITY.md) and [third-party notices](NOTICE.md). ScreenMir never silently installs privileged drivers, changes firewall settings or persists the local API key. The automatic connection reads the native service’s current-user DPAPI-protected credential only after confirming the expected process owns the loopback listener. The audio meter reads peak levels only; it does not record or send audio.

## Development and verification

Windows prerequisites: Node.js 24, .NET 8 SDK, Windows 10 build 19041 or newer, internet for dependency restore.

```powershell
./scripts/build-windows.ps1
```

A successful local build produces the versioned setup and portable EXEs in `dist/` and prints their hashes. The GitHub workflow creates and publishes `SHA256SUMS.txt`.

```bash
npm test
npm run check
npm run test:ui
npm run test:desktop
```

Install dependencies and Playwright Chromium first for the UI test; build the native helper and use Windows for the desktop test. The [Windows workflow](https://github.com/thekingisalwaystheking/ScreenMir/actions/workflows/windows.yml) runs core tests, syntax checks, native helper compilation, archive safety, audio-meter and endpoint enumeration checks, UI smoke tests, real Electron startup and isolated IPC verification, both EXE packages and checksums. Mock tests do not substitute for actual phone tests.

## Roadmap

- [ ] Validate USB and Wi-Fi capture on representative iPhone and Android devices.
- [ ] Reproduce BGMI audio behavior with phone microphone and teammate voice enabled; measure audio dropouts and latency.
- [x] Add 30 FPS, explicit video buffering policy, audio codec/bitrate/buffering settings and native-only performance mode.
- [x] Add a local timing target, user-observed latency statistics, and a controlled audio continuity probe.
- [ ] Expose additional iOS quality controls if the engine API supports them.
- [ ] Improve audio controls, setup guidance and troubleshooting from hardware test results.
- [ ] Measure sustainable resolution and FPS, end-to-end latency, sound sync and PC resource usage.
- [ ] Explore virtual camera, direct GPU texture integration, and local replay after the core capture path is validated.

These are planned improvements, not promises of currently available features. Report reproducible issues with OS, phone model, engine version, transport, selected settings and steps to reproduce. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License and credits

ScreenMir's original source is licensed under [GPL-3.0-only](LICENSE). It integrates with the separately distributed [Mirract / iPhoneMirror](https://github.com/RayrenSX/iPhoneMirror), [scrcpy](https://github.com/Genymobile/scrcpy), [NAudio](https://github.com/naudio/NAudio) and other credited dependencies. Native engines and drivers are not bundled in the ScreenMir installer; the verified iPhone package downloads automatically upon USB detection when automatic detection is enabled, and other components are prepared on request. All third-party licenses, brand ownership and credits are preserved in [NOTICE.md](NOTICE.md).



<div align="center">

**Free local capture, built for creators.**

[Download ScreenMir](https://github.com/thekingisalwaystheking/ScreenMir/releases/tag/v0.3.2) · [Report an issue](https://github.com/thekingisalwaystheking/ScreenMir/issues)

</div>
