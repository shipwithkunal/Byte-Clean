import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import {
  ActivityLogEntry,
  AppSettings,
  CleanActionResult,
  NavTab,
  OverviewData,
  PcBoostResult
} from './types/api';
import { formatBytes, formatCount, shortOsName } from './utils/format';
import { applyAppearance } from './utils/theme';
import { OverviewPage } from './pages/OverviewPage';
import { PcBoostPage } from './pages/PcBoostPage';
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
  const [scanPathHint, setScanPathHint] = useState<string | null>(null);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [smartScanning, setSmartScanning] = useState(false);
  const [quickCleaning, setQuickCleaning] = useState(false);
  const [boosting, setBoosting] = useState(false);
  const [selectedDriveIdx, setSelectedDriveIdx] = useState(0);
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);
  const [activityLog, setActivityLog] = useState<ActivityLogEntry[]>([]);
  const [helpOpen, setHelpOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4500);
  }, []);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdQuery('');
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setHelpOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const appendLog = useCallback(
    async (
      action: string,
      detail: string,
      freedBytes = 0,
      itemsCount = 0,
      status: 'Success' | 'Partial' | 'Info' = 'Success'
    ) => {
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
      showToast(`Smart scan complete: ${formatBytes(data.smart.totalReclaimableBytes)} reclaimable.`);
    } finally {
      setSmartScanning(false);
    }
  };

  const handleQuickCleanSafe = async () => {
    if (!overview) return;
    const safeIds = overview.smart.categories
      .flatMap((c) => c.items)
      .filter((i) => i.selectedByDefault)
      .map((i) => i.id);
    if (safeIds.length === 0) return;

    setQuickCleaning(true);
    try {
      const res = await window.byteClean.invokeEngine<CleanActionResult>('smart_clean', {
        itemIds: safeIds,
        useRecycleBin: false
      });
      await appendLog(
        'Quick Temp & Cache Clean',
        `Cleaned ${safeIds.length} safe locations`,
        res.freedBytes,
        res.removedCount,
        res.failedCount > 0 ? 'Partial' : 'Success'
      );
      const skipped = res.skippedInUseCount ? ` (${formatCount(res.skippedInUseCount)} in use skipped)` : '';
      showToast(`Cleaned ${formatBytes(res.freedBytes)} (${formatCount(res.removedCount)} files removed)${skipped}!`);
      await loadOverview();
    } finally {
      setQuickCleaning(false);
    }
  };

  const handleQuickBoost = async () => {
    setBoosting(true);
    try {
      const boostStatus = overview?.boost ?? (await window.byteClean.invokeEngine('boost_status'));
      const pids = (boostStatus?.stoppableProcesses ?? [])
        .filter((p) => p.recommendedToStop)
        .map((p) => p.pid);
      const res = await window.byteClean.invokeEngine<PcBoostResult>('boost_run', {
        pidsToStop: pids,
        trimRam: true,
        cleanTemp: true,
        flushDns: true
      });
      await appendLog(
        '1-Click PC Boost',
        `RAM ${res.beforeRamPercent}% → ${res.afterRamPercent}% | Stopped ${res.processesStopped} bloat apps`,
        res.ramFreedBytes + res.tempClearedBytes,
        res.processesStopped,
        'Success'
      );
      showToast(
        `PC Boosted! Freed ${formatBytes(res.ramFreedBytes)} RAM + ${formatBytes(res.tempClearedBytes)} Temp (${res.beforeRamPercent}% → ${res.afterRamPercent}%).`
      );
      await loadOverview();
    } finally {
      setBoosting(false);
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

  const handleQuickAnalyzePath = (targetPath: string) => {
    setScanPathHint(targetPath);
    setActiveTab('analyzer');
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

  const commandActions = useMemo(() => {
    const base = [
      { label: 'Go to System Overview', hint: 'Dashboard', run: () => handleNavigate('overview') },
      { label: 'Run 1-Click PC Boost Now', hint: 'RAM & CPU turbo', run: () => void handleQuickBoost() },
      { label: 'Open PC Boost Studio', hint: 'Stop bloat & trim RAM', run: () => handleNavigate('boost') },
      { label: 'Open Smart Cleanup', hint: 'Temp, browser & Recycle Bin', run: () => handleNavigate('smart') },
      { label: 'Open Disk Analyzer (Roomy Treemap)', hint: 'Treemap, Junk & Dupes', run: () => handleNavigate('analyzer') },
      { label: 'Open Disk Repair & Troubleshooter', hint: 'CHKDSK, SFC, DISM, Speed Test', run: () => handleNavigate('it-tools') },
      { label: 'Open Startup Manager', hint: 'Boot impact control', run: () => handleNavigate('startup') },
      { label: 'Open Privacy Cleanup', hint: 'Browser & Windows traces', run: () => handleNavigate('privacy') },
      { label: 'Open App Uninstaller', hint: 'Programs & AppData leftovers', run: () => handleNavigate('uninstaller') },
      { label: 'Switch Theme / Dark Mode', hint: 'Settings & Themes', run: () => handleNavigate('settings') }
    ];
    for (const d of overview?.drives ?? []) {
      base.push({
        label: `Scan Drive ${d.label} (${d.name}) in Roomy Treemap`,
        hint: formatBytes(d.usedBytes, 0),
        run: () => handleQuickAnalyzePath(`${d.name}\\`)
      });
    }
    const q = cmdQuery.trim().toLowerCase();
    return q ? base.filter((a) => a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q)) : base;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmdQuery, overview]);

  const osLabel = overview ? shortOsName(overview.osCaption, overview.osBuild) : 'Windows 11';

  return (
    <div className="app-shell">
      <TitleBar
        theme={settings.theme}
        onCycleTheme={handleCycleTheme}
        onOpenAppearance={() => handleNavigate('settings')}
        onOpenCommandPalette={() => {
          setCmdQuery('');
          setCmdOpen(true);
        }}
      />

      <div className="app-body">
        <Sidebar
          activeTab={activeTab}
          onSelect={(t) => handleNavigate(t)}
          reclaimableBytes={overview?.smart.totalReclaimableBytes ?? 0}
          ramLoadPercent={overview?.boost?.ramLoadPercent}
          hostname={overview?.hostname || 'WORKSTATION'}
          osLabel={osLabel}
        />

        <main className="main-content">
          {activeTab === 'overview' && (
            <OverviewPage
              overview={overview}
              loading={loadingOverview}
              scanning={smartScanning}
              quickCleaning={quickCleaning}
              boosting={boosting}
              selectedDriveIndex={selectedDriveIdx}
              onSelectDrive={setSelectedDriveIdx}
              settings={settings}
              onRunSmartScan={handleSmartScan}
              onQuickCleanSafe={handleQuickCleanSafe}
              onQuickBoost={handleQuickBoost}
              onQuickAnalyzePath={handleQuickAnalyzePath}
              onNavigate={handleNavigate}
              onOpenHelp={() => setHelpOpen(true)}
            />
          )}

          {activeTab === 'boost' && (
            <PcBoostPage
              initialStatus={overview?.boost}
              onBoostComplete={async (res) => {
                await appendLog(
                  '1-Click PC Boost',
                  `RAM ${res.beforeRamPercent}% → ${res.afterRamPercent}% | Stopped ${res.processesStopped} processes`,
                  res.ramFreedBytes + res.tempClearedBytes,
                  res.processesStopped,
                  'Success'
                );
                await loadOverview();
              }}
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
              places={overview?.places ?? []}
              settings={settings}
              initialSubTab={subTabHint}
              initialScanPath={scanPathHint}
              onConsumeScanPath={() => setScanPathHint(null)}
              onCleaned={handleCleaned}
            />
          )}

          {activeTab === 'startup' && (
            <StartupManagerPage
              onLogged={(action, detail) => appendLog(action, detail, 0, 1, 'Info')}
            />
          )}

          {activeTab === 'privacy' && <PrivacyCleanupPage onCleaned={handleCleaned} />}

          {activeTab === 'uninstaller' && (
            <AppUninstallerPage
              onLogged={(action, detail) => appendLog(action, detail, 0, 1, 'Info')}
              onCleaned={handleCleaned}
            />
          )}

          {activeTab === 'it-tools' && (
            <ItDiskToolsPage
              drives={overview?.drives ?? []}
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

      {toast && (
        <div className="toast-banner" role="status">
          <span>{toast}</span>
          <button className="link-btn" onClick={() => setToast(null)}>Dismiss</button>
        </div>
      )}

      {cmdOpen && (
        <div className="modal-backdrop" onClick={() => setCmdOpen(false)}>
          <div className="modal-card" style={{ padding: 16 }} onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              className="input-text"
              style={{ width: '100%', marginBottom: 10 }}
              placeholder="Jump to tool, drive scan, PC boost, or repair…"
              value={cmdQuery}
              onChange={(e) => setCmdQuery(e.target.value)}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 320, overflowY: 'auto' }}>
              {commandActions.map((act) => (
                <button
                  key={act.label}
                  className="nav-item"
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => {
                    setCmdOpen(false);
                    act.run();
                  }}
                >
                  <span>{act.label}</span>
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{act.hint}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {helpOpen && (
        <div className="modal-backdrop" onClick={() => setHelpOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Byte-Clean — Shortcuts &amp; IT Quick Guide</h3>
            <ul style={{ color: 'var(--text-secondary)', fontSize: 13.5, lineHeight: 1.65, paddingLeft: 20 }}>
              <li><strong>Ctrl+K:</strong> Open Quick Jump command palette anywhere.</li>
              <li><strong>Disk Analyzer Shortcuts:</strong> <code className="mono">Ctrl+O</code> pick folder, <code className="mono">Ctrl+R</code> rescan, <code className="mono">Backspace</code> go up folder, <code className="mono">Ctrl+1..5</code> switch views.</li>
              <li><strong>Fast Temp Deletion:</strong> Smart Cleanup cleans unlocked temp/cache files in parallel and safely skips locked files in use.</li>
              <li><strong>1-Click PC Boost:</strong> Trims working-set RAM, stops selected background bloat apps, clears `%TEMP%`, and flushes DNS.</li>
              <li><strong>Disk Repair &amp; Speed Test:</strong> Run `CHKDSK /scan`, `SFC`, `DISM`, `defrag /O`, and 64 MB throughput benchmarks inside Disk Repair &amp; IT.</li>
            </ul>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18 }}>
              <span style={{ fontSize: 12.5, color: 'var(--brand-steel)', fontWeight: 600 }}>Developed by Kunal Turkar</span>
              <button className="btn-primary" onClick={() => setHelpOpen(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
