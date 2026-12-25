# Security

Please do not publish device serial numbers, screenshot content, streamer credentials, or phone logs containing private information. Report suspected vulnerabilities privately to the repository owner.

ScreenMir does not relay media to a cloud service, collect accounts, or send automatic diagnostics. The native iPhone capture library ships with ScreenMir and communicates over a private inherited stdio pipe; the renderer has no direct executable or network access. Local live-window monitoring requires an explicit user-selected capture window and short-lived one-time video grant. It captures video only, not the desktop or microphone. Wireless receiving is opt-in; use only trusted local networks. Device setup requires confirmation and Windows authorization for any privileged driver changes, and iOS Trust prompts cannot be bypassed. Diagnostics copied by the app omit raw device identifiers.

Pre-release binaries are unsigned. Check artifact hashes, confirm the source commit and workflow, and do not run arbitrary unsigned downloads from third parties.
