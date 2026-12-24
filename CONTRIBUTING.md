# Contributing

Install Node.js 24 and use the documented Windows build instructions. Run `npm test`, `npm run check`, and, with Playwright Chromium installed, `npm run test:ui`. Windows CI also compiles AudioBridge and launches the real Electron app for IPC checks.

Changes involving video, audio, drivers, or device compatibility must include a physical test description and a redacted compatibility report. Do not represent mock tests as hardware tests. Keep the native engine adapters independent and the renderer isolated. Do not add watermarking, cloud relay, accounts, or subscription gates. Follow the existing GPL-3.0-only project license and upstream notices.
