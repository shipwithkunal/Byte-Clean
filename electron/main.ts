import { app, BrowserWindow, clipboard, dialog, ipcMain } from 'electron';
import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

let mainWindow: BrowserWindow | null = null;
let engineProc: ChildProcessWithoutNullStreams | null = null;
let requestCounter = 1;
const pendingCalls = new Map<string, PendingCall>();

function getEngineExecutable(): { cmd: string; args: string[]; cwd: string } {
  const prodExe = path.join(process.resourcesPath, 'engine', 'ByteClean.Engine.exe');
  if (app.isPackaged && fs.existsSync(prodExe)) {
    return { cmd: prodExe, args: ['--server'], cwd: path.dirname(prodExe) };
  }
  const devReleaseExe = path.join(__dirname, '..', 'engine', 'bin', 'Release', 'net9.0-windows', 'ByteClean.Engine.exe');
  if (fs.existsSync(devReleaseExe)) {
    return { cmd: devReleaseExe, args: ['--server'], cwd: path.dirname(devReleaseExe) };
  }
  const devDebugExe = path.join(__dirname, '..', 'engine', 'bin', 'Debug', 'net9.0-windows', 'ByteClean.Engine.exe');
  if (fs.existsSync(devDebugExe)) {
    return { cmd: devDebugExe, args: ['--server'], cwd: path.dirname(devDebugExe) };
  }
  return {
    cmd: 'dotnet',
    args: ['run', '--project', path.join(__dirname, '..', 'engine', 'ByteClean.Engine.csproj'), '--', '--server'],
    cwd: path.join(__dirname, '..')
  };
}

function startEngine() {
  if (engineProc && !engineProc.killed) return;
  const spec = getEngineExecutable();
  engineProc = spawn(spec.cmd, spec.args, {
    cwd: spec.cwd,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true
  });

  const rl = readline.createInterface({ input: engineProc.stdout });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    try {
      const msg = JSON.parse(line);
      if (msg.event === 'scan_progress') {
        mainWindow?.webContents.send('engine:progress', msg);
        return;
      }
      if (msg.id && pendingCalls.has(String(msg.id))) {
        const call = pendingCalls.get(String(msg.id))!;
        pendingCalls.delete(String(msg.id));
        if (msg.error) call.reject(new Error(String(msg.error)));
        else call.resolve(msg.result);
      }
    } catch {
      // Ignore non-JSON stderr/banner lines
    }
  });

  engineProc.stderr.on('data', (chunk) => {
    console.error('[ByteClean.Engine]', chunk.toString());
  });

  engineProc.on('exit', () => {
    for (const [, call] of pendingCalls) {
      call.reject(new Error('Engine process exited unexpectedly.'));
    }
    pendingCalls.clear();
    engineProc = null;
  });
}

function invokeEngine(method: string, params: Record<string, unknown>): Promise<unknown> {
  if (!engineProc || engineProc.killed) {
    startEngine();
  }
  return new Promise((resolve, reject) => {
    if (!engineProc || !engineProc.stdin.writable) {
      reject(new Error('Engine process is not available.'));
      return;
    }
    const id = String(requestCounter++);
    pendingCalls.set(id, { resolve, reject });
    const payload = JSON.stringify({ id, method, params }) + '\n';
    engineProc.stdin.write(payload, 'utf8');
  });
}

function getSettingsPath(): string {
  return path.join(app.getPath('userData'), 'byteclean-settings.json');
}

function getActivityPath(): string {
  return path.join(app.getPath('userData'), 'byteclean-activity.json');
}

const DEFAULT_SETTINGS = {
  useRecycleBin: true,
  useCompressedSize: true,
  duplicateMinSizeMb: 1,
  excludePaths: ['C:\\Windows\\WinSxS', 'C:\\System Volume Information'],
  scheduleEnabled: true,
  scheduleDay: 'Sunday',
  scheduleTime: '09:00 AM',
  autoSmartScanOnLaunch: true,
  shredPasses: 2,
  theme: 'light',
  accent: 'indigo',
  density: 'comfortable',
  reducedMotion: false,
  treemapPalette: 'vibrant'
};

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
    }
  } catch {
    // ignore corrupt file
  }
  return fallback;
}

function writeJsonFile(filePath: string, data: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function createWindow() {
  const iconPath = path.join(__dirname, '..', 'assets', 'icon.png');
  const savedSettings = readJsonFile(getSettingsPath(), DEFAULT_SETTINGS);
  const bgMap: Record<string, string> = {
    light: '#F7F8FC',
    dark: '#0F1420',
    midnight: '#0C1826',
    obsidian: '#080A0F'
  };
  const winBg = bgMap[String(savedSettings.theme || 'light')] || '#F7F8FC';

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    frame: false,
    backgroundColor: winBg,
    title: 'Byte-Clean',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  const screenshotArg = process.argv.find((a) => a.startsWith('--verify-screenshot='));
  const themeArg = process.argv.find((a) => a.startsWith('--verify-theme='));
  if (screenshotArg && mainWindow) {
    const outPath = screenshotArg.slice('--verify-screenshot='.length);
    const forcedTheme = themeArg ? themeArg.slice('--verify-theme='.length) : null;
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        if (!mainWindow) return;
        if (forcedTheme) {
          await mainWindow.webContents.executeJavaScript(
            `document.documentElement.dataset.theme = ${JSON.stringify(forcedTheme)}; document.documentElement.dataset.dark = ${JSON.stringify(forcedTheme !== 'light')};`
          );
          await new Promise((r) => setTimeout(r, 200));
        }
        const img = await mainWindow.webContents.capturePage();
        fs.writeFileSync(outPath, img.toPNG());
        app.quit();
      }, 4000);
    });
  }

  const isDev = !app.isPackaged && process.env.VITE_DEV_SERVER !== '0';
  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');

  if (isDev && !fs.existsSync(distIndex)) {
    mainWindow.loadURL('http://localhost:5173');
  } else if (process.env.BYTECLEAN_DEV === '1') {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(distIndex);
  }
}

app.whenReady().then(() => {
  startEngine();
  createWindow();

  ipcMain.handle('engine:invoke', (_e, method: string, params: Record<string, unknown>) =>
    invokeEngine(method, params || {})
  );

  ipcMain.handle('dialog:pickFolder', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select folder or drive to analyze',
      properties: ['openDirectory']
    });
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
  });

  ipcMain.handle('dialog:pickFiles', async () => {
    if (!mainWindow) return [];
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select files for secure shredding',
      properties: ['openFile', 'multiSelections']
    });
    return res.canceled ? [] : res.filePaths;
  });

  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return mainWindow.isMaximized();
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);

  ipcMain.handle('app:getSettings', () => readJsonFile(getSettingsPath(), DEFAULT_SETTINGS));
  ipcMain.handle('app:saveSettings', (_e, next: Record<string, unknown>) => {
    const merged = { ...DEFAULT_SETTINGS, ...next };
    writeJsonFile(getSettingsPath(), merged);
    return true;
  });

  ipcMain.handle('app:getActivityLog', () => readJsonFile<unknown[]>(getActivityPath(), []));
  ipcMain.handle('app:appendActivityLog', (_e, entry: Record<string, unknown>) => {
    const list = readJsonFile<Record<string, unknown>[]>(getActivityPath(), []);
    const item = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry
    };
    const updated = [item, ...list].slice(0, 250);
    writeJsonFile(getActivityPath(), updated);
    return updated;
  });
  ipcMain.handle('app:clearActivityLog', () => {
    writeJsonFile(getActivityPath(), []);
    return true;
  });

  ipcMain.handle('app:copyText', (_e, text: string) => {
    clipboard.writeText(text);
    return true;
  });

  ipcMain.handle('app:exportReport', async (_e, reportData: Record<string, unknown>) => {
    if (!mainWindow) return { saved: false };
    const stamp = new Date().toISOString().slice(0, 10);
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Byte-Clean IT Audit Report',
      defaultPath: `ByteClean-IT-Audit-${stamp}.json`,
      filters: [
        { name: 'JSON Audit Report', extensions: ['json'] },
        { name: 'HTML Summary Report', extensions: ['html'] }
      ]
    });
    if (res.canceled || !res.filePath) return { saved: false };

    if (res.filePath.endsWith('.html')) {
      const html = buildHtmlReport(reportData);
      fs.writeFileSync(res.filePath, html, 'utf8');
    } else {
      fs.writeFileSync(res.filePath, JSON.stringify({ generatedBy: 'Byte-Clean (Developed by Kunal Turkar)', generatedAt: new Date().toISOString(), ...reportData }, null, 2), 'utf8');
    }
    return { saved: true, path: res.filePath };
  });

  ipcMain.handle('app:launchItCommand', (_e, commandId: string) => {
    const map: Record<string, string> = {
      dism_analyze: 'DISM /Online /Cleanup-Image /AnalyzeComponentStore',
      dism_cleanup: 'DISM /Online /Cleanup-Image /StartComponentCleanup',
      dism_restore: 'DISM /Online /Cleanup-Image /RestoreHealth',
      sfc: 'sfc /scannow',
      chkdsk: 'chkdsk C: /scan',
      defrag_optimize: 'defrag C: /O',
      wu_reset: 'net stop wuauserv & net stop bits & net start bits & net start wuauserv',
      winsock_reset: 'netsh winsock reset & ipconfig /flushdns',
      cleanmgr: 'cleanmgr.exe',
      resmon: 'resmon.exe',
      diskmgmt: 'diskmgmt.msc'
    };
    const cmd = map[commandId];
    if (!cmd) return { launched: false, message: 'Unknown IT tool command.' };
    try {
      if (commandId === 'cleanmgr' || commandId === 'resmon' || commandId === 'diskmgmt') {
        spawn('cmd.exe', ['/c', 'start', '', cmd], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
        return { launched: true, message: `Launched ${cmd}` };
      }
      const psCmd = `Start-Process cmd.exe -ArgumentList '/k ${cmd.replace(/'/g, "''")}' -Verb RunAs`;
      spawn('powershell.exe', ['-NoProfile', '-Command', psCmd], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      return { launched: true, message: `Opened elevated terminal for ${commandId.toUpperCase()}` };
    } catch (err) {
      return { launched: false, message: String(err) };
    }
  });

  ipcMain.handle('app:relaunchAsAdmin', () => {
    try {
      const exe = process.execPath;
      const args = app.isPackaged ? [] : [path.join(__dirname, '..')];
      const argStr = args.length > 0 ? `-ArgumentList '${args.map((a) => a.replace(/'/g, "''")).join("','")}'` : '';
      const ps = `Start-Process -FilePath '${exe.replace(/'/g, "''")}' ${argStr} -Verb RunAs`;
      spawn('powershell.exe', ['-NoProfile', '-Command', ps], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      app.quit();
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('app:cleanAsAdmin', async (_e, itemIds: string[], useRecycleBin: boolean) => {
    const spec = getEngineExecutable();
    if (!spec.cmd.toLowerCase().endsWith('.exe')) {
      return {
        freedBytes: 0,
        removedCount: 0,
        failedCount: 1,
        usedRecycleBin: false,
        errors: ['Elevated cleanup requires compiled ByteClean.Engine.exe.'],
        skippedInUseCount: 0,
        accessDeniedCount: 0,
        needsAdminIds: []
      };
    }

    const outFile = path.join(app.getPath('temp'), `byteclean-elevated-${Date.now()}.json`);
    const idsArg = itemIds.join(',');
    const recycleArg = useRecycleBin ? ' --recycle' : '';
    const argString = `smart-clean "${idsArg}"${recycleArg} --out "${outFile}"`;
    const ps = `Start-Process -FilePath '${spec.cmd.replace(/'/g, "''")}' -ArgumentList '${argString.replace(/'/g, "''")}' -Verb RunAs -Wait -WindowStyle Hidden`;

    await new Promise<void>((resolve) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true });
      child.on('exit', () => resolve());
      child.on('error', () => resolve());
    });

    try {
      if (fs.existsSync(outFile)) {
        const parsed = JSON.parse(fs.readFileSync(outFile, 'utf8'));
        fs.unlinkSync(outFile);
        return parsed;
      }
    } catch {
      // fall through
    }
    return {
      freedBytes: 0,
      removedCount: 0,
      failedCount: 1,
      usedRecycleBin: false,
      errors: ['Elevation cancelled or elevated cleanup produced no output.'],
      skippedInUseCount: 0,
      accessDeniedCount: 0,
      needsAdminIds: itemIds
    };
  });
});

app.on('window-all-closed', () => {
  if (engineProc && !engineProc.killed) {
    engineProc.kill();
  }
  if (process.platform !== 'darwin') app.quit();
});

function buildHtmlReport(data: Record<string, unknown>): string {
  const escaped = JSON.stringify(data, null, 2)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Byte-Clean IT System & Storage Audit</title>
<style>
  body { font-family: Inter, Segoe UI, sans-serif; background: #F2F7FA; color: #182E46; padding: 32px; }
  .card { max-width: 960px; margin: 0 auto; background: #fff; border: 1px solid #d9e4ec; border-radius: 14px; padding: 28px; }
  h1 { margin: 0 0 6px; color: #182E46; }
  p { color: #395871; margin-top: 0; }
  pre { background: #F2F7FA; padding: 16px; border-radius: 10px; overflow: auto; font-size: 12px; border: 1px solid #dbe5ee; }
  footer { margin-top: 20px; font-size: 12px; color: #6D8CA0; }
</style>
</head>
<body>
  <div class="card">
    <h1>Byte-Clean — IT System &amp; Storage Audit Report</h1>
    <p>Generated on ${new Date().toLocaleString()}</p>
    <pre>${escaped}</pre>
    <footer>Byte-Clean PC Cleaner &amp; IT Disk Suite · Developed by Kunal Turkar</footer>
  </div>
</body>
</html>`;
}
