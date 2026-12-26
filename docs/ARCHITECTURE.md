# ScreenMir architecture — v0.4.3

ScreenMir owns the desktop UI, connection state, policy and clean native preview. The Windows build compiles the pinned GPL native USB and wireless capture core; an x64 .NET WinForms host calls the versioned C API and attaches the native D3D11 renderer to a ScreenMir-owned child HWND. The renderer consumes NV12 directly. No upstream mirroring GUI, local automation HTTP server or external app installation is necessary.

Electron uses a context-isolated renderer and validated main-process IPC. The capture host communicates via bounded inherited stdio messages. Device IDs are per-process salted tokens. The driver helper runs in headless mode; an explicit user decision and Windows elevation are required before installing or repairing a selected filter. See NOTICE.md for source provenance.

## USB startup and recovery

Discover physical USB presence and perform one explicit pairing metadata refresh when a device arrives. Pause discovery while capture activates, runs or reports a failure. Report success only after decoded frames. On -2104 (QuickTime handshake timeout) or -2105 (no initial video/decoded frame), stop and destroy the session, verify successful USB restoration, and refresh metadata for the same trusted device. If it is still paired with accessible Lockdown, attempt the alternate USB protocol once. Other errors do not trigger this retry. Diagnostics record stage, frame/audio counts, USB restoration and trust confirmation when available. No pairing deletion, repeated filter installation, or automatic reboot. The retry is tested at controller level; physical-device validation is outstanding.

## Audio

AirPlay advertises a selected, allowlisted source capability separately from the local renderer limit. The default is 1920 × 1080 / 60; stable is 1280 × 720 / 30; native-class is 2880 × 2880 / 60. The phone may negotiate different actual media dimensions. The optional newest-video policy trades audio synchronization for freshness. The capture window can be explicitly restored and its existing renderer refreshed; status reports HWND visibility and decoded-frame counters.

The core forwards captured system/game audio to Windows WASAPI; a low-buffer playback policy is used for wired capture. The phone microphone remains available to the game; ScreenMir does not request it. In-game chat behavior and whether teammate audio is included depend on iOS and the game. A separate PC microphone is the OBS commentary source. Hybrid Bluetooth A2DP audio is experimental and must be tested on the actual phone.

## Distribution

The Windows workflow pins the upstream revision, builds only required native targets, builds the headless driver helper, and bundles the SHA-256-verified Android runtime. The installer and portable executable contain all capture components. Device driver installation is a separate privileged operation only when required. Runtime settings cannot select a different iOS executable. Source, licenses and the build recipe are documented in NOTICE.md.

### Native viewport transforms

The ScreenMir host uses the pinned core’s per-window rotation and corner profile APIs, plus a GPL source patch (scripts/patch-preview.ps1) for edge crop in the existing NV12 shader. Crop is applied once, before any optional limited-resolution copy pass. This keeps the device session, audio, and decoded source size unchanged. The capture window follows decoded aspect changes and manual quarter turns; screenshots apply the same crop and rotation separately.
