import React, { useCallback, useEffect, useState } from 'react';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import {
  ActivityLogEntry,
  AppSettings,
  CleanActionResult,
  NavTab,
  OverviewData
} from './types/api';
import { shortOsName } from './utils/format';
import { applyAppearance } from './utils/theme';
import { OverviewPage } from './pages/OverviewPage';
import { SmartCleanupPage } from './pages/SmartCleanupPage';
import { DiskAnalyzerPage } from './pages/DiskAnalyzerPage';
import { StartupManagerPage } from './pages/StartupManagerPage';
import { PrivacyCleanupPage } from './pages/PrivacyCleanupPage';
import { AppUninstallerPage } from './pages/AppUninstallerPage';
import { ItDiskToolsPage } from './pages/ItDiskToolsPage';
import { ActivityLogPage } from './pages/ActivityLogPage';
import { SettingsPage } from './pages/SettingsPage';

const DEFAULT_SETTINGS: AppSettings = {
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

function readBootAppearance(): Partial<AppSettings> {
  try {
    const raw = localStorage.getItem('byteclean:appearance');
    if (raw) return JSON.parse(raw) as Partial<AppSettings>;
  } catch {
    // ignore
  }
  return {};
}

const INITIAL_SETTINGS: AppSettings = { ...DEFAULT_SETTINGS, ...readBootAppearance() };
applyAppearance(INITIAL_SETTINGS);

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [subTabHint, setSubTabHint] = useState<string | null>(null);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [smartScanning, setSmartScanning] = useState(false);
  const [selectedDriveIdx, setSelectedDriveIdx] = useState(0);
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);
  const [activityLog, setActivityLog] = useState<ActivityLogEntry[]>([]);
  const [helpOpen, setHelpOpen] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const data = await window.byteClean.invokeEngine<OverviewData>('overview');
      setOverview(data);
    } catch (err) {
      console.error('Failed to load overview:', err);
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    Promise.all([
      window.byteClean.getSettings().then((loaded) => {
        const merged = { ...DEFAULT_SETTINGS, ...loaded };
        setSettings(merged);
        applyAppearance(merged);
        return merged;
      }),
      window.byteClean.getActivityLog().then(setActivityLog),
      loadOverview()
    ]).catch(console.error);
  }, [loadOverview]);

  useEffect(() => {
    applyAppearance(settings);
    if (settings.theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyAppearance(settings);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings]);

  const appendLog = useCallback(
    async (action: string, detail: string, freedBytes = 0, itemsCount = 0, status: 'Success' | 'Partial' | 'Info' = 'Success') => {
      const next = await window.byteClean.appendActivityLog({
        action,
        detail,
        freedBytes,
        itemsCount,
        status
      });
      setActivityLog(next);
    },
    []
  );

  const handleSmartScan = async () => {
    setSmartScanning(true);
    try {
      const data = await window.byteClean.invokeEngine<OverviewData>('overview');
      setOverview(data);
      await appendLog(
        'Smart scan completed',
        `Health score ${data.smart.healthScore}/100 (${data.smart.healthLabel})`,
        0,
        data.smart.totalItems,
        'Info'
      );
    } finally {
      setSmartScanning(false);
    }
  };

  const handleCleaned = async (res: CleanActionResult, detail: string) => {
    await appendLog(
      res.usedRecycleBin ? 'Moved to Recycle Bin' : 'Cleaned items',
      detail,
      res.freedBytes,
      res.removedCount,
      res.failedCount > 0 ? 'Partial' : 'Success'
    );
    await loadOverview();
  };

  const handleNavigate = (tab: NavTab, subTab?: string) => {
    setSubTabHint(subTab ?? null);
    setActiveTab(tab);
  };

  const handleSaveSettings = async (next: AppSettings) => {
    applyAppearance(next);
    await window.byteClean.saveSettings(next);
    setSettings(next);
    await appendLog('Updated settings', `Theme: ${next.theme} (${next.accent})`, 0, 0, 'Info');
  };

  const handleCycleTheme = async () => {
    const order: AppSettings['theme'][] = ['light', 'dark', 'midnight', 'obsidian'];
    const idx = order.indexOf(settings.theme);
    const nextTheme = order[(idx + 1) % order.length];
    const next = { ...settings, theme: nextTheme };
    applyAppearance(next);
    setSettings(next);
    await window.byteClean.saveSettings(next);
  };

  const osLabel = overview ? shortOsName(overview.osCaption, overview.osBuild) : 'Windows 11';

  return (
    <div className="app-shell">
      <TitleBar
        theme={settings.theme}
        onCycleTheme={handleCycleTheme}
        onOpenAppearance={() => handleNavigate('settings')}
      />

      <div className="app-body">
        <Sidebar
          activeTab={activeTab}
          onSelect={(t) => handleNavigate(t)}
          reclaimableBytes={overview?.smart.totalReclaimableBytes ?? 0}
          hostname={overview?.hostname || 'WORKSTATION'}
          osLabel={osLabel}
        />

        <main className="main-content">
          {activeTab === 'overview' && (
            <OverviewPage
              overview={overview}
              loading={loadingOverview}
              scanning={smartScanning}
              selectedDriveIndex={selectedDriveIdx}
              onSelectDrive={setSelectedDriveIdx}
              settings={settings}
              onRunSmartScan={handleSmartScan}
              onNavigate={handleNavigate}
              onOpenHelp={() => setHelpOpen(true)}
            />
          )}

          {activeTab === 'smart' && (
            <SmartCleanupPage
              smartData={overview?.smart ?? null}
              focusCategoryId={subTabHint}
              settings={settings}
              onRescan={handleSmartScan}
              onCleaned={handleCleaned}
            />
          )}

          {activeTab === 'analyzer' && (
            <DiskAnalyzerPage
              drives={overview?.drives ?? []}
              settings={settings}
              initialSubTab={subTabHint}
              onCleaned={handleCleaned}
            />
          )}

          {activeTab === 'startup' && (
            <StartupManagerPage
              onLogged={(action, detail) => appendLog(action, detail, 0, 1, 'Info')}
            />
          )}

          {activeTab === 'privacy' && (
            <PrivacyCleanupPage onCleaned={handleCleaned} />
          )}

          {activeTab === 'uninstaller' && (
            <AppUninstallerPage
              onLogged={(action, detail) => appendLog(action, detail, 0, 1, 'Info')}
              onCleaned={handleCleaned}
            />
          )}

          {activeTab === 'it-tools' && (
            <ItDiskToolsPage
              settings={settings}
              onCleaned={handleCleaned}
              onLogged={(action, detail) => appendLog(action, detail, 0, 1, 'Info')}
            />
          )}

          {activeTab === 'activity' && (
            <ActivityLogPage
              entries={activityLog}
              onClear={async () => {
                await window.byteClean.clearActivityLog();
                setActivityLog([]);
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPage
              settings={settings}
              onLivePreview={(next) => {
                applyAppearance(next);
                setSettings(next);
              }}
              onSave={handleSaveSettings}
            />
          )}
        </main>
      </div>

      {helpOpen && (
        <div className="modal-backdrop" onClick={() => setHelpOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Byte-Clean — Quick Reference &amp; IT Notes</h3>
            <ul style={{ color: 'var(--text-secondary)', fontSize: 13.5, lineHeight: 1.65, paddingLeft: 20 }}>
              <li><strong>Safe by default:</strong> Cleanups move files to the Windows Recycle Bin unless permanent wipe or Shredder is explicitly chosen.</li>
              <li><strong>Roomy-grade Disk Analyzer:</strong> Parallel multi-core scanning, squarified treemap (click to inspect, double-click to drill down), protected dev junk detectors, and 3-pass SHA-256 duplicate finder.</li>
              <li><strong>IT Disk Tools:</strong> Hardware S.M.A.R.T. status, WinSxS / VSS / Pagefile / RAM footprint, empty folder &amp; broken shortcut sweeper, NIST shredder, and elevated DISM/SFC launchers.</li>
              <li><strong>CLI Companion:</strong> Run <code className="mono">ByteClean.Engine.exe --help</code> in PowerShell for headless IT scripting (`scan`, `junk --clean`, `dupes`, `smart-scan`, `disk-health`).</li>
            </ul>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18 }}>
              <span style={{ fontSize: 12.5, color: '#6D8CA0', fontWeight: 600 }}>Developed by Kunal Turkar</span>
              <button className="btn-primary" onClick={() => setHelpOpen(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
