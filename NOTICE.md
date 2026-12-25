# Third-party engines

ScreenMir is an original desktop application released under GPL-3.0-only. It integrates with independently installed software through documented APIs; it does not bundle or redistribute either mirroring engine. ScreenMir automatically prepares the pinned iPhone package when an iPhone is detected (with automatic detection enabled); Android preparation is on request. Third-party drivers are installed only through their approved installation prompts.

- [Mirract / iPhoneMirror](https://github.com/RayrenSX/iPhoneMirror) v1.8.5: GPL-3.0-only; native USB and AirPlay mirroring, Windows audio, independent preview. Copyright remains with upstream authors.
- [scrcpy](https://github.com/Genymobile/scrcpy): Apache-2.0; Android capture and playback. Download from its official releases only.
- Electron: MIT and third-party Chromium/Node notices (included by Electron's packager).
- [NAudio.Wasapi](https://github.com/naudio/NAudio) v2.2.1: MIT; Windows playback-level meter.
- Windows AudioPlaybackConnection: Windows OS API. Windows and Apple drivers are not redistributed.
- OBS Studio: independent GPL-2.0-or-later application, not bundled.



ScreenMir’s own driver setup panel invokes the pinned native driver component through its documented first-run IPC; the original signed driver installers, licensing and publisher identity are preserved. The optional advanced recovery interface is supplied by the upstream component.
