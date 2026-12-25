# USB and gameplay compatibility triage

Scope: ScreenMir 0.4.2, the pinned native library 1.8.5, Windows 10/11 and physical iPhone/iPad. The following reports identify test scenarios, not verified ScreenMir fixes.

| Upstream report | ScreenMir response | Required hardware validation |
| --- | --- | --- |
| [#113](https://github.com/RayrenSX/iPhoneMirror/issues/113), QuickTime handshake -2104 | Capture controller releases USB, confirms same trusted phone, switches protocol once, then stops retrying; explicit selected-device repair and copied diagnostic result. | iPhone 15 Pro Max running the user's iOS version; no repeated Trust prompt, decoded frames, successful teardown and reconnect. |
| [#65](https://github.com/RayrenSX/iPhoneMirror/issues/65), -2105 after startup or reconnection | A single alternate-mode retry is allowed following confirmed USB restoration and trust; diagnostics distinguish no video packets from decoder failure. Driver readiness alone does not establish streaming compatibility. | Verify both USB modes, frame/audio counts and clean restoration; the upstream report involved a mixed Apple filter stack, not proven on this PC. |
| [#140](https://github.com/RayrenSX/iPhoneMirror/issues/140), iPhone 15 Pro USB activation -2101 | Preserve error stage/code; no automatic repeated retries or filter replacement; use ready checks and explicit repair. | Test both protocols and USB ports; verify Apple's USB stack, filter and service readiness. |
| [#144](https://github.com/RayrenSX/iPhoneMirror/issues/144), driver installation blocked by endpoint security | Do not bypass security software. Use original signed driver payload and authorized Windows elevation; surface unsuccessful installation. | Test clean Windows installation, administrator cancellation and endpoint-protection rejection. |
| [#125](https://github.com/RayrenSX/iPhoneMirror/issues/125) and [#132](https://github.com/RayrenSX/iPhoneMirror/issues/132), orientation errors in games | Independent D3D11 window receives native decoded output without a second compulsory render pass. Orientation behavior remains a hardware test item. | Start and stop while BGMI is landscape; rotate portrait/landscape 10 times; verify uncropped, correctly oriented OBS capture. |
| [#120](https://github.com/RayrenSX/iPhoneMirror/pull/120), receiver may report ready without listening | Only show capture active following real decoded frames, not receiver status. | Test receiver start with occupied ports and reconnects, on an authorized private network. |

## For the first iPhone 15 Pro Max test

1. Exit previously running mirroring applications normally so they cannot compete for USB. Open ScreenMir and plug in an unlocked phone.
2. Approve Trust if requested; a photos-only access dialog is not equivalent. Use a data-capable cable and direct USB port.
3. If driver checks indicate missing support, install recommended drivers from ScreenMir and approve Windows prompts. Repair a device only when necessary; do not repeatedly reinstall drivers.
4. Open capture. If -2104 or -2105 occurs, observe the single compatibility retry and copy the sanitized diagnostic report if it still fails. If USB restoration or trust fails, ScreenMir stops the retry. Replug or restart the phone/PC as appropriate.
5. Start BGMI and confirm landscape video, game sound, team voices, and that the phone mic continues reaching teammates. Use a separate XLR/PC mic in OBS. Repeat mic on/off ten times; check that OBS records game and teammate audio throughout.
6. Measure phone-to-preview separately from phone-to-OBS. Record at least 20 observed samples for p95, not inferred FPS/latency. Target below 50 ms remains unverified.

The independent capture and recovery policy do not guarantee an iOS USB protocol fix, universal audio continuity, native 4K source frames or driver compatibility.
