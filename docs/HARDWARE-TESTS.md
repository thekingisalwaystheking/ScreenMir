# Real-device acceptance matrix
Run on Windows 10 22H2 and Windows 11 x64; include at least one Lightning iPhone, one USB-C iPhone, an iPad and two Android devices (different vendors). Record exact OS, game, engine version, phone model, wired/wireless setup and whether Windows Bluetooth receiver is available. Do not upload private identifiers.

## Required BGMI tests (repeat for each audio transport)
1. Trust device, start capture and open native window.
2. Add native video window and the correct audio source to OBS. Confirm no duplicate desktop/app audio.
3. With mic off, verify footsteps/gunshots through PC-connected wired headphones.
4. Join squad; ask teammate to speak. Activate team mic while recording. Teammate verifies your phone mic. Confirm team audio remains in PC headphones and recording; repeat 10 toggles.
5. Check your own commentary separately via PC mic. Do not assume the native audio track includes the phone mic.
6. If USB audio fails, repeat with paired A2DP route; disable duplicate native source. Document extra latency and route changes. Do not assert an automatic route switch.
7. Export separate pass/fail report for each route. If any check fails mark setup not compatible.
8. Repeat with AirPlay, portrait/landscape rotations, lock/unlock and USB unplug/replug.
9. Observe sustained 60 FPS gameplay and resolution with real native statistics/recording. Run 3-hour soak; check CPU/GPU, audio underruns, disconnects and thermal/device charging behavior.
10. Measure glass-to-glass latency externally; engineering target p95 below 50 ms over USB on compatible hardware, not yet verified. Use Benchmark with at least 20 same-frame observations. Record source and native-window clocks in one high-speed camera frame, repeat for OBS separately, and export raw samples. Test 120 FPS and 4K only on compatible devices; no promise.

## Installer tests
Clean Windows VM: install, launch, verify no admin or firewall changes; test portable extraction, missing engine, unauthorized phone, native-host timeout, handshake failure and teardown, Bluetooth unavailable, cancel file chooser, stop and release and process cleanup. Confirm SHA-256. Verify app starts after Windows updates. Check OBS recordings.

## Audio continuity and route verification
Select the real Windows playback endpoint, start the meter, play continuous known audio and mark mic-off / mic-on phases in Audio Lab. Record unavailable samples separately from low readings. Four seconds of low observed peaks is a troubleshooting cue, not evidence of dropped packets. Compare native session count and mute state, verify team voice using a teammate and record an OBS clip. On hybrid routes use a single audio capture source and test Bluetooth disconnection with and without the optional bounded retry. Never capture the phone microphone as an OBS commentary source by default; use the independent PC/XLR microphone.

See [USB compatibility triage](USB-COMPATIBILITY.md) for the reported handshake, activation, driver-security and rotation regression cases.
