# Byte-Clean

**Byte-Clean** is a full-fledged Windows PC Cleaner, Multi-Core Disk Space Analyzer, and IT Diagnostics Suite — developed by **Kunal Turkar**.

Download ready-to-use Windows executables from [**Releases**](https://github.com/shipwithkunal/Byte-Clean/releases) (`Byte-Clean-Setup-1.0.0.exe` installer or `Byte-Clean-Portable-1.0.0.exe` standalone portable `.exe` with no `.NET` or Node.js prerequisites).

---

## Key Features

### 1. System Overview & Smart Cleanup
- **Live System Health Score (0–100)** gauge & reclaimable space summary.
- Scans **User Temp**, **Windows Temp**, **Crash Dumps & Minidumps**, **DirectX Shader Cache**, **Explorer Thumbnail Cache**, **Windows Error Reports**, **Chrome / Edge / Brave / Firefox Caches**, **Windows Update Downloads**, **Prefetch**, **Dev Package Caches**, and the **Windows Recycle Bin**.
- **Safe-first deletion**: moves cleaned items to the **Windows Recycle Bin** by default (`SHFileOperationW` with `FOF_ALLOWUNDO`), with built-in critical OS path protection.
- **Storage Overview**: per-drive capacity breakdown (`Apps`, `System`, `Personal files`, `Other`) with drive selector.

### 2. Multi-Core Disk Analyzer (Inspired by [`pravin/roomy`](https://github.com/pravin/roomy))
- **Parallel NTFS Scanner** with real physical size inspection (`GetCompressedFileSizeW` on compressed/sparse files), junction loop safety, live progress streaming, and instant cancellation.
- **Interactive Squarified Treemap** (Bruls–Huizing–van Wijk layout) with cushion-shaded file-type tiles, category highlight filters, hover tooltips, click inspection, and double-click drill-down.
- **List View** with space share bars and quick **Open / Reveal in Explorer / Copy Path / Move to Recycle Bin** actions.
- **Developer Junk Detector** for `node_modules` (lockfile-verified), Rust `target`, `.NET bin/obj`, `.venv`/`venv`, `__pycache__`, `.pytest_cache`, `.mypy_cache`, `.ruff_cache`, `.next`, `.nuxt`, `.svelte-kit`, `.parcel-cache`, `.turbo`, Gradle `build`/`.gradle`, `Pods`, `.dart_tool`, `.zig-cache`, and global npm/pnpm/Yarn/Cargo/Gradle/pip/uv/NuGet caches — protected by `OFF_LIMITS` guards so installed software (`Program Files`, `.vscode/extensions`, `$Recycle.Bin`, nested `node_modules`) is never touched.
- **3-Pass Duplicate Finder** (Exact Size → 64 KB prefix SHA-256 → Full-file SHA-256) that preserves the shortest-path copy automatically so every file keeps at least one copy.
- **Large & Stale File Hunter** filtered by minimum size (`25 MB`–`1 GB+`) and untouched age (`30d`–`365d+`).

### 3. Startup Manager, Privacy Cleanup & App Uninstaller
- **Startup Manager**: inspects `HKCU`/`HKLM` `Run` keys, `StartupApproved` binary state, and Startup Folders with live Enable/Disable toggles and impact ratings (`High` / `Medium` / `Low`).
- **Privacy Cleanup**: inspects Chrome, Edge, Brave, and Firefox history, cookies, autofill, and sessions (with running-browser warnings), plus Windows Recent, `RunMRU`, and `ipconfig /flushdns`.
- **App Uninstaller**: enumerates installed desktop apps from Windows Uninstall Registry keys, launches native uninstallers, and scans for orphan `AppData` leftover folders.

### 4. Advanced IT Disk & System Tools
- **Physical Drives & S.M.A.R.T. Health** via Windows Storage WMI (`MSFT_PhysicalDisk` & `MSFT_StorageReliabilityCounter`) showing bus/media type, firmware, temperature, wear level, and operational health.
- **Windows Storage Footprint**: live RAM meter, `pagefile.sys`, `hiberfil.sys`, `WinSxS`, Windows Update cache, Recycle Bin, and VSS Shadow Copy storage.
- **Top Memory Consumers** live process working-set & private-bytes monitor.
- **Empty Folder & Broken Shortcut Sweeper** for 0-byte empty folders and dead `.lnk` shortcuts.
- **Secure File Shredder** (1–3 pass cryptographic random + zero overwrite & filename obfuscation with typed confirmation).
- **Elevated IT Maintenance Launchers** (`DISM /AnalyzeComponentStore`, `DISM /StartComponentCleanup`, `sfc /scannow`, `chkdsk C: /scan`, `diskmgmt.msc`, `resmon.exe`) and **JSON/HTML IT Audit Report Export**.

### 5. Themes & Customization
- **5 Workspace Themes**: **Clean Light**, **Slate Dark**, **Midnight Navy**, **Obsidian OLED**, and **Match Windows** (`prefers-color-scheme` auto-sync).
- **6 Accent & Hero Presets**: Figma Indigo, Brand Steel, Emerald, Royal Violet, Arctic Cyan, and Amber Gold.
- **Layout Density & Visual Controls**: `Comfortable` vs `Compact (IT Pro)` density, `Vibrant` / `Pastel` / `Brand Navy & Steel` treemap palettes, and `Reduce Animations` toggle.

### 6. CLI Companion (`ByteClean.Engine.exe`)
```powershell
.\ByteClean.Engine.exe --help
.\ByteClean.Engine.exe smart-scan
.\ByteClean.Engine.exe disk-health
.\ByteClean.Engine.exe scan D:\Projects
.\ByteClean.Engine.exe junk D:\Projects --clean
.\ByteClean.Engine.exe dupes D:\Downloads
```

---

## Tech Stack
- **Native Engine**: `.NET 9` C# (`ByteClean.Engine`) with Win32 P/Invoke & Windows Storage WMI, compiled self-contained for `win-x64`.
- **Desktop Shell**: Electron + TypeScript (`electron/main.ts` & `electron/preload.ts`) communicating via NDJSON stdio IPC.
- **Frontend**: React 19 + TypeScript + Vite (`src/`).

---

## Development & Building from Source

```powershell
# Install dependencies
npm install

# Build .NET 9 engine + Vite React UI + Electron main/preload
npm run build

# Run all engine (xUnit) & UI (Vitest) unit tests
npm test

# Launch desktop app locally
npm start

# Package standalone Windows Installer & Portable EXE into release/
npm run dist:win
```

---

## License
Released under the [Apache License 2.0](LICENSE). Developed by **Kunal Turkar**.
