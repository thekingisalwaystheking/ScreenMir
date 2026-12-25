# Security

Please do not publish Mirract API keys, device serial numbers, screenshot content, streamer credentials, or phone logs containing private information. Report suspected vulnerabilities privately to the repository owner.

ScreenMir does not relay media off the local computer, collect accounts, or send automatic diagnostics. User-selected native executables must be from the official upstream releases. App control is restricted to explicit typed IPC methods. The iOS HTTP API authenticates through a memory-only key and connects only to loopback. Automatic connection verifies that the selected native executable owns the loopback listener before reading its current-user DPAPI-protected key. ScreenMir never writes the plaintext key to disk or sends it to the renderer. Local live window monitoring requires an explicit user-selected window and a short-lived one-time video grant; no microphone or desktop display capture. Bluetooth pairing and USB driver installation are deliberately left to the operating system and upstream engine.

Pre-release binaries are unsigned. Check artifact hashes, confirm the source commit and workflow, and do not run arbitrary unsigned downloads from third parties. Future signed builds are optional and would require a separate decision.
