# PC Housekeeping

An all-in-one Windows 11 housekeeping app built with Electron. It has these pages:

- **Windows Update:** lists and installs updates through the Windows Update API.
- **NVIDIA driver:** checks for a newer Game Ready driver, downloads it and installs it.
- **Drivers:** shows driver ages, driver updates from Windows Update, and links to Intel Driver & Support Assistant.
- **App updates:** updates apps with winget.
- **Installed apps:** a Control Panel–style app list that uninstalls apps and removes their leftover folders.
- **Startup apps:** turns apps that start with Windows on or off.
- **Clean up:** CCleaner-style junk cleaning, plus emptying the Recycle Bin.
- **Disk space:** WinDirStat-style. Scans a drive or folder and shows a clickable ring chart, a size-sorted list and a file types chart.
- **Cache viewer:** CacheMonkey-style. Finds images, GIFs, videos and audio in app caches so you can preview, save, delete or clear them.

The app updates itself from a watched folder and can take its name and icon from App Icon Kit.

## Layout
- `app/` is the Electron app: `main.js`, `cache.js`, `disk.js`, `lib.js`, `preload.js`, `updater.ps1` and `ui/`.
- `build/build.sh` builds the portable win-x64 zip and the small app-only update zip. It needs `build/electron.zip` (Electron 45.8.2, win32-x64) and `npm i @electron/asar resedit pe-library` in `build/tools`.
- `dev/` has a browser preview with mock data (`dev/preview.html`).
- `test/` has unit tests (`node --test test/lib.test.js`).

Archive copy, version 1.4.0.

## License
MIT. See [LICENSE](LICENSE).
