# Architecture and extension decisions

## Runtime boundaries
Video and audio capture/decode/render remain within the native engine. The Electron process is a control plane and never retransmits media to the cloud. Avoid PNG polling for real-time preview: it would be wasteful and add latency. A still frame is requested only on the explicit Snapshot action. The optional video-only monitor uses Electron native window capture after an explicit local window selection and one-time authorization. It never captures microphones, desktop displays or cloud output. OBS should use the native capture window to avoid the extra monitor hop. The streaming destination is configured in OBS, not ScreenMir. No stream token is collected.

Electron main process handles validated IPC and a single active capture workflow. Renderer is isolated and sandboxed; content security policy blocks external requests. The Mirract HTTP adapter only uses loopback and refuses redirects/non-2xx responses, bounded payloads and timed out operations. Authentication is memory-only. Scrcpy and ADB use spawn argv without shell expansion; no untrusted remote code or custom shell commands. The Bluetooth helper enumerates a paired source and opens a native Windows playback connection; it does not capture or inject phone mic data.

## Future growth without redesign
- Replace/extend Mirract adapter with a native SDK IPC integration if upstream makes a stable public API; keep engine-specific quality and control capability descriptions.
- Add an independent AudioMonitor adapter for genuine device/session meters and route change alerts; WASAPI loopback is not proof of capture of separate team and game channels.
- For internal preview, use GPU texture sharing via D3D11/DXGI or native embedded render surface on an authenticated IPC boundary. Do not poll PNGs at 60 FPS.
- Add recording, replay, RTMP, virtual camera and OBS plugin capabilities only after handling pause/resize/orientation/disconnect and testing.
- Add a measurement harness with synchronized high-speed camera or externally timestamped video/audio signals. Report median/p95 latency, actual resolution, measured FPS and dropped frames, not advertised settings.
- Separate routes: phone game output, inbound teammates, phone mic uplink, and streamer commentary. Some devices combine game/team into one stereo stream; do not expose separate sliders unless physically separate tracks are available.
- Persist compatibility reports locally, optionally allow explicit anonymized export by users. No telemetry by default.

## Known limits of the current release
The source currently integrates two external engines rather than bundling or modifying them. USB protocol behavior, audio routing after game mic activation, A2DP support, Wi-Fi firewall behavior and maximum capture rate must be checked on physical hardware. No Windows UI or helper binary was tested on actual Windows in the development container. Build workflow verifies packaging and PE headers, not device performance. Do not label a GitHub pre-release a stable release until hardware validation passes.
