import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FileWarning,
  FolderSearch,
  Gauge,
  HardDrive,
  Network,
  Play,
  RefreshCw,
  Shield,
  ShieldAlert,
  Terminal,
  Trash2,
  Wrench
} from 'lucide-react';
import {
  AppSettings,
  CleanActionResult,
  DiagnosticCommandResult,
  DiskSpeedResult,
  DriveOverview,
  EmptyDirOrShortcut,
  PhysicalDisk,
  ProcessMemory,
  SystemFootprint,
  TroubleshootHealth
} from '../types/api';
import { formatBytes } from '../utils/format';

type ToolsTab = 'repair' | 'benchmark' | 'footprint' | 'sweeper';

interface ItDiskToolsPageProps {
  drives: DriveOverview[];
  settings: AppSettings;
  onCleaned: (res: CleanActionResult, detail: string) => Promise<void>;
  onLogged: (action: string, detail: string) => Promise<void>;
}

export const ItDiskToolsPage: React.FC<ItDiskToolsPageProps> = ({
  drives,
  settings,
  onCleaned,
  onLogged
}) => {
  const [tab, setTab] = useState<ToolsTab>('repair');
  const [disks, setDisks] = useState<PhysicalDisk[]>([]);
  const [footprint, setFootprint] = useState<SystemFootprint | null>(null);
  const [processes, setProcesses] = useState<ProcessMemory[]>([]);
  const [troubleshoot, setTroubleshoot] = useState<TroubleshootHealth | null>(null);
  const [loading, setLoading] = useState(true);

  // Repair & Diagnostics runner
  const [selectedDrive, setSelectedDrive] = useState('C:');
  const [runningTool, setRunningTool] = useState<string | null>(null);
  const [diagOutput, setDiagOutput] = useState<DiagnosticCommandResult | null>(null);

  // Drive speed benchmark
  const [benching, setBenching] = useState(false);
  const [benchResult, setBenchResult] = useState<DiskSpeedResult | null>(null);

  // Empty dirs & broken shortcuts
  const [sweeperItems, setSweeperItems] = useState<EmptyDirOrShortcut[]>([]);
  const [sweeping, setSweeping] = useState(false);

  // Secure Shredder
  const [shredTargets, setShredTargets] = useState<string[]>([]);
  const [shredConfirmText, setShredConfirmText] = useState('');
  const [shredding, setShredding] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [d, f, p, t] = await Promise.all([
        window.byteClean.invokeEngine<PhysicalDisk[]>('disk_health'),
        window.byteClean.invokeEngine<SystemFootprint>('system_footprint'),
        window.byteClean.invokeEngine<ProcessMemory[]>('top_processes', { count: 15 }),
        window.byteClean.invokeEngine<TroubleshootHealth>('troubleshoot_health')
      ]);
      setDisks(d);
      setFootprint(f);
      setProcesses(p);
      setTroubleshoot(t);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const runDiagnostic = async (toolId: string) => {
    setRunningTool(toolId);
    setBanner(null);
    try {
      const res = await window.byteClean.invokeEngine<DiagnosticCommandResult>('run_diagnostic', {
        toolId,
        drive: selectedDrive
      });
      setDiagOutput(res);
      await onLogged('Disk Repair / Diagnostic', `${res.title} (${res.status})`);
    } finally {
      setRunningTool(null);
    }
  };

  const runBenchmark = async () => {
    setBenching(true);
    setBanner(null);
    try {
      const res = await window.byteClean.invokeEngine<DiskSpeedResult>('disk_benchmark', {
        drive: `${selectedDrive}\\`,
        sizeMb: 64
      });
      setBenchResult(res);
      await onLogged('Disk Speed Benchmark', `${res.drive}: Write ${res.seqWriteMBps} MB/s, Read ${res.seqReadMBps} MB/s`);
    } catch (err) {
      setBanner(`Benchmark failed: ${String(err)}`);
    } finally {
      setBenching(false);
    }
  };

  const runSweeper = async () => {
    const picked = await window.byteClean.pickFolder();
    if (!picked) return;
    setSweeping(true);
    setBanner(null);
    try {
      const res = await window.byteClean.invokeEngine<EmptyDirOrShortcut[]>('empty_and_shortcuts', {
        path: picked
      });
      setSweeperItems(res);
      setBanner(`Scanned ${picked}: found ${res.length} empty folders / broken shortcuts.`);
    } finally {
      setSweeping(false);
    }
  };

  const cleanSweeper = async () => {
    if (sweeperItems.length === 0) return;
    const paths = sweeperItems.map((i) => i.path);
    const res = await window.byteClean.invokeEngine<CleanActionResult>('trash_paths', {
      paths,
      useRecycleBin: true
    });
    await onCleaned(res, `Swept ${res.removedCount} empty folders & broken shortcuts`);
    setSweeperItems([]);
    setBanner(`Moved ${res.removedCount} empty folders / broken shortcuts to Recycle Bin.`);
  };

  const runShred = async () => {
    if (shredTargets.length === 0 || shredConfirmText.trim().toUpperCase() !== 'SHRED') return;
    setShredding(true);
    setBanner(null);
    try {
      const res = await window.byteClean.invokeEngine<CleanActionResult>('shred_files', {
        paths: shredTargets,
        passes: settings.shredPasses || 2
      });
      await onCleaned(res, `Securely shredded ${res.removedCount} files (${settings.shredPasses}-pass overwrite)`);
      setBanner(`Securely shredded ${res.removedCount} files (${formatBytes(res.freedBytes)} wiped).`);
      setShredTargets([]);
      setShredConfirmText('');
    } finally {
      setShredding(false);
    }
  };

  const launchCommand = async (id: string) => {
    const res = await window.byteClean.launchItCommand(id);
    setBanner(res.message);
    if (res.launched) {
      await onLogged('IT System Command', res.message);
    }
  };

  const exportReport = async () => {
    const res = await window.byteClean.exportAuditReport({
      footprint,
      physicalDisks: disks,
      troubleshoot,
      benchResult,
      topProcesses: processes
    });
    if (res.saved && res.path) {
      setBanner(`Exported IT audit report to ${res.path}`);
      await onLogged('Exported IT Audit Report', res.path);
    }
  };

  const ramUsed = footprint ? Math.max(0, footprint.totalRamBytes - footprint.availableRamBytes) : 0;
  const ramPct = footprint && footprint.totalRamBytes > 0 ? Math.round((ramUsed / footprint.totalRamBytes) * 100) : 0;

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Disk repair, troubleshooter &amp; IT tools</h1>
          <p className="page-subtitle">
            Verify &amp; repair NTFS drives, check Windows image integrity (SFC/DISM), benchmark disk speed, and audit system hardware.
          </p>
        </div>
        <div className="header-actions">
          {!footprint?.isAdmin && (
            <button className="btn-secondary" onClick={() => window.byteClean.relaunchAsAdmin()}>
              <Shield size={14} />
              <span>Elevate as Admin</span>
            </button>
          )}
          <button className="btn-secondary" onClick={exportReport}>
            <Download size={15} />
            <span>Export IT audit</span>
          </button>
          <button className="btn-secondary" onClick={loadAll} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div className="tab-pills">
          <button className={`tab-pill ${tab === 'repair' ? 'active' : ''}`} onClick={() => setTab('repair')}>
            <Wrench size={14} />
            <span>Repair &amp; Troubleshoot</span>
          </button>
          <button className={`tab-pill ${tab === 'benchmark' ? 'active' : ''}`} onClick={() => setTab('benchmark')}>
            <Gauge size={14} />
            <span>Speed Test &amp; S.M.A.R.T.</span>
          </button>
          <button className={`tab-pill ${tab === 'footprint' ? 'active' : ''}`} onClick={() => setTab('footprint')}>
            <Cpu size={14} />
            <span>OS Footprint &amp; Processes</span>
          </button>
          <button className={`tab-pill ${tab === 'sweeper' ? 'active' : ''}`} onClick={() => setTab('sweeper')}>
            <FolderSearch size={14} />
            <span>Sweeper &amp; Shredder</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>Target drive:</span>
          <select
            className="select-input"
            value={selectedDrive}
            onChange={(e) => setSelectedDrive(e.target.value)}
          >
            {drives.length > 0 ? (
              drives.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.label} ({d.name})
                </option>
              ))
            ) : (
              <option value="C:">Windows (C:)</option>
            )}
          </select>
        </div>
      </div>

      {banner && (
        <div className="card card-banner-info" style={{ padding: '10px 16px', fontSize: 13, fontWeight: 600 }}>
          {banner}
        </div>
      )}

      {tab === 'repair' && (
        <>
          {/* Live Windows Health & Troubleshooter Summary */}
          {troubleshoot && (
            <div className="grid-4">
              <div className="card">
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', fontWeight: 700 }}>WINDOWS UPDATE</div>
                <div style={{ marginTop: 6, fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                  {troubleshoot.windowsUpdateRunning ? <CheckCircle2 size={16} color="var(--green)" /> : <AlertTriangle size={16} color="var(--amber)" />}
                  <span>{troubleshoot.windowsUpdateRunning ? 'Service Running' : 'Stopped / Idle'}</span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                  BITS: {troubleshoot.bitsRunning ? 'OK' : 'Idle'} · CryptSvc: {troubleshoot.cryptSvcRunning ? 'OK' : 'Stopped'}
                </div>
              </div>

              <div className="card">
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', fontWeight: 700 }}>NETWORK &amp; DNS</div>
                <div style={{ marginTop: 6, fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Network size={16} color={troubleshoot.internetReachable ? 'var(--green)' : 'var(--red)'} />
                  <span>{troubleshoot.internetReachable ? `Online (${troubleshoot.latencyMs} ms)` : 'Offline / Blocked'}</span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>Ping check to 1.1.1.1</div>
              </div>

              <div className="card">
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', fontWeight: 700 }}>BROKEN PATH ENTRIES</div>
                <div style={{ marginTop: 6, fontSize: 15, fontWeight: 700 }}>
                  {troubleshoot.brokenPathEntries.length} missing folders
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>User &amp; Machine PATH audit</div>
              </div>

              <div className="card">
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', fontWeight: 700 }}>PRIVILEGE LEVEL</div>
                <div style={{ marginTop: 6, fontSize: 15, fontWeight: 700 }}>
                  {troubleshoot.isAdmin ? 'Administrator (Full)' : 'Standard User'}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                  {troubleshoot.isAdmin ? 'In-app repair ready' : 'Elevated terminal available'}
                </div>
              </div>
            </div>
          )}

          {/* Disk & System Repair Actions */}
          <div className="grid-2">
            <section className="card">
              <div className="card-header">
                <div>
                  <h3 className="card-title">Disk &amp; Windows repair tools</h3>
                  <p className="card-subtitle">Run diagnostics directly in-app (when elevated) or launch in an Admin UAC terminal.</p>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {[
                  { id: 'chkdsk_scan', elevatedId: 'chkdsk', title: `Check & Scan Drive Errors (${selectedDrive})`, desc: 'Runs online NTFS filesystem health check (`chkdsk /scan`).' },
                  { id: 'defrag_optimize', elevatedId: 'defrag_optimize', title: `Optimize / SSD TRIM Drive (${selectedDrive})`, desc: 'Issues TRIM on SSDs or defragments HDD partitions (`defrag /O`).' },
                  { id: 'sfc_verify', elevatedId: 'sfc', title: 'Verify & Repair System Files (SFC)', desc: 'Checks integrity of protected Windows OS files (`sfc`).' },
                  { id: 'dism_check', elevatedId: 'dism_restore', title: 'DISM Component Store Repair', desc: 'Verifies or repairs Windows servicing store (`DISM /RestoreHealth`).' },
                  { id: 'flush_dns', elevatedId: 'winsock_reset', title: 'Network & DNS Troubleshooter', desc: 'Flushes DNS cache or resets Winsock catalog cleanly.' },
                  { id: 'wu_services', elevatedId: 'wu_reset', title: 'Windows Update Service Troubleshooter', desc: 'Checks or restarts BITS & Windows Update services.' }
                ].map((tool) => (
                  <div
                    key={tool.id}
                    className="card-subtle"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>{tool.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{tool.desc}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                      <button
                        className="btn-secondary"
                        style={{ padding: '6px 10px', fontSize: 12 }}
                        disabled={runningTool !== null}
                        onClick={() => runDiagnostic(tool.id)}
                      >
                        <Play size={12} />
                        <span>{runningTool === tool.id ? 'Running…' : 'Run'}</span>
                      </button>
                      <button
                        className="btn-primary"
                        style={{ padding: '6px 10px', fontSize: 12 }}
                        title="Launch in elevated Administrator Command Prompt"
                        onClick={() => launchCommand(tool.elevatedId)}
                      >
                        <Terminal size={12} />
                        <span>Admin</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Live Diagnostic Console + Recommendations + Broken PATH */}
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="card-header" style={{ marginBottom: 0 }}>
                <div>
                  <h3 className="card-title">Diagnostic output &amp; findings</h3>
                  <p className="card-subtitle">Live command output, PATH audit, and repair advice</p>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn-secondary" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => launchCommand('diskmgmt')}>
                    Disk Mgmt
                  </button>
                  <button className="btn-secondary" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => launchCommand('cleanmgr')}>
                    CleanMgr
                  </button>
                </div>
              </div>

              {diagOutput ? (
                <div className="card-subtle">
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 12.5 }}>
                    <strong>{diagOutput.title}</strong>
                    <span className={`pill-tag ${diagOutput.exitCode === 0 ? 'safe' : 'moderate'}`}>
                      {diagOutput.status} ({diagOutput.seconds}s)
                    </span>
                  </div>
                  <pre className="mono" style={{ margin: 0, whiteSpace: 'pre-wrap', maxHeight: 220, overflowY: 'auto', fontSize: 11.5, color: 'var(--text-primary)' }}>
                    {diagOutput.output}
                  </pre>
                </div>
              ) : (
                <div className="card-subtle" style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  Select any diagnostic tool on the left to inspect its live output here.
                </div>
              )}

              {troubleshoot && (
                <>
                  <div>
                    <strong style={{ fontSize: 13 }}>System recommendations</strong>
                    <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                      {troubleshoot.recommendations.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>

                  {troubleshoot.brokenPathEntries.length > 0 && (
                    <div>
                      <strong style={{ fontSize: 13 }}>Stale / broken PATH directories</strong>
                      <div className="mono" style={{ marginTop: 6, maxHeight: 110, overflowY: 'auto', fontSize: 11, color: 'var(--amber)' }}>
                        {troubleshoot.brokenPathEntries.map((p) => (
                          <div key={p}>{p}</div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        </>
      )}

      {tab === 'benchmark' && (
        <>
          {/* Drive Speed Benchmark */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Real Disk Read / Write Speed Benchmark ({selectedDrive})</h3>
                <p className="card-subtitle">
                  Writes &amp; reads a 64 MB `WriteThrough` test file on {selectedDrive} and deletes it immediately.
                </p>
              </div>
              <button className="btn-primary" disabled={benching} onClick={runBenchmark}>
                <Gauge size={15} />
                <span>{benching ? 'Benchmarking 64 MB…' : `Run speed test on ${selectedDrive}`}</span>
              </button>
            </div>

            {benchResult ? (
              <div className="grid-3">
                <div className="card-subtle">
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}>SEQUENTIAL READ</div>
                  <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--green)', marginTop: 4 }}>
                    {benchResult.seqReadMBps} MB/s
                  </div>
                </div>
                <div className="card-subtle">
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}>SEQUENTIAL WRITE</div>
                  <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--indigo)', marginTop: 4 }}>
                    {benchResult.seqWriteMBps} MB/s
                  </div>
                </div>
                <div className="card-subtle">
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}>TEST PAYLOAD</div>
                  <div style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                    {benchResult.testSizeMb} MB in {benchResult.seconds}s
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                Click &ldquo;Run speed test&rdquo; to measure real NVMe/SSD/HDD throughput on {selectedDrive}.
              </div>
            )}
          </section>

          {/* Physical Disks & SMART Health */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Physical drives &amp; S.M.A.R.T. health</h3>
                <p className="card-subtitle">Direct Windows Storage WMI hardware telemetry</p>
              </div>
              <span className="badge-soft">{disks.length} physical drives</span>
            </div>

            {loading ? (
              <div style={{ color: 'var(--text-secondary)', padding: 16 }}>Querying storage controller…</div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>Bus / Media</th>
                    <th>Capacity</th>
                    <th>Firmware</th>
                    <th>Temp / Wear</th>
                    <th>Health</th>
                  </tr>
                </thead>
                <tbody>
                  {disks.map((d) => (
                    <tr key={`${d.deviceId}-${d.serialNumber}`}>
                      <td>
                        <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}>
                          <HardDrive size={15} color="var(--brand-steel)" />
                          <span>{d.model}</span>
                        </div>
                        {d.serialNumber && <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>SN: {d.serialNumber}</div>}
                      </td>
                      <td><span className="pill-tag info">{d.interfaceType} · {d.mediaType}</span></td>
                      <td style={{ fontWeight: 700 }}>{formatBytes(d.sizeBytes, 0)}</td>
                      <td className="mono">{d.firmwareVersion || '—'}</td>
                      <td>
                        {d.temperatureCelsius !== null ? `${d.temperatureCelsius}°C` : '—'}
                        {d.wearLevelPercent !== null ? ` · ${d.wearLevelPercent}% wear` : ''}
                      </td>
                      <td>
                        <span className={`pill-tag ${d.healthStatus === 'Healthy' ? 'safe' : 'moderate'}`}>
                          {d.healthStatus} ({d.operationalStatus})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}

      {tab === 'footprint' && footprint && (
        <>
          <div className="grid-2">
            <section className="card">
              <div className="card-header">
                <div>
                  <h3 className="card-title">Windows storage footprint</h3>
                  <p className="card-subtitle">System-reserved files, caches, and shadow copies</p>
                </div>
                <span className={`pill-tag ${footprint.isAdmin ? 'safe' : 'moderate'}`}>
                  {footprint.isAdmin ? 'Administrator' : 'Standard User'}
                </span>
              </div>

              <div className="legend-list">
                <div className="legend-row">
                  <span className="legend-left">Pagefile (`pagefile.sys`)</span>
                  <span className="legend-val">{formatBytes(footprint.pagefileBytes)}</span>
                </div>
                <div className="legend-row">
                  <span className="legend-left">Hibernation (`hiberfil.sys`)</span>
                  <span className="legend-val">
                    {footprint.hibernationEnabled ? formatBytes(footprint.hibernationFileBytes) : 'Disabled'}
                  </span>
                </div>
                <div className="legend-row">
                  <span className="legend-left">Windows Component Store (`WinSxS` est.)</span>
                  <span className="legend-val">{formatBytes(footprint.winSxSBytes)}</span>
                </div>
                <div className="legend-row">
                  <span className="legend-left">Windows Update Downloads</span>
                  <span className="legend-val">{formatBytes(footprint.windowsUpdateCacheBytes)}</span>
                </div>
                <div className="legend-row">
                  <span className="legend-left">VSS Shadow Copy Storage</span>
                  <span className="legend-val">
                    {footprint.vssShadowStorageUsedBytes > 0
                      ? `${formatBytes(footprint.vssShadowStorageUsedBytes)} / ${formatBytes(footprint.vssShadowStorageMaxBytes)}`
                      : '0 B (or requires Admin)'}
                  </span>
                </div>
                <div className="legend-row">
                  <span className="legend-left">Recycle Bin ({footprint.recycleBinItems} items)</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="legend-val">{formatBytes(footprint.recycleBinBytes)}</span>
                    {footprint.recycleBinBytes > 0 && (
                      <button
                        className="link-btn"
                        onClick={async () => {
                          await window.byteClean.invokeEngine('empty_recycle_bin');
                          await loadAll();
                        }}
                      >
                        Empty
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <div>
                  <h3 className="card-title">System memory &amp; utilities</h3>
                  <p className="card-subtitle">Live RAM pressure &amp; native Windows consoles</p>
                </div>
                <Activity size={17} color="var(--brand-steel)" />
              </div>

              <div style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                  <strong>Physical Memory (RAM)</strong>
                  <span>
                    {formatBytes(ramUsed)} / {formatBytes(footprint.totalRamBytes)} ({ramPct}%)
                  </span>
                </div>
                <div className="seg-bar" style={{ marginBottom: 0 }}>
                  <div
                    className="seg-part"
                    style={{
                      width: `${ramPct}%`,
                      background: ramPct > 85 ? 'var(--red)' : 'var(--indigo)'
                    }}
                  />
                </div>
              </div>

              <div className="grid-2" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <button className="btn-secondary" onClick={() => launchCommand('dism_analyze')}>DISM Analyze Store</button>
                <button className="btn-secondary" onClick={() => launchCommand('dism_cleanup')}>DISM Cleanup Store</button>
                <button className="btn-secondary" onClick={() => launchCommand('diskmgmt')}>Disk Management</button>
                <button className="btn-secondary" onClick={() => launchCommand('resmon')}>Resource Monitor</button>
              </div>
            </section>
          </div>

          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Top memory-consuming processes</h3>
                <p className="card-subtitle">Live working set &amp; private RAM footprint</p>
              </div>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>PID</th>
                  <th>Process</th>
                  <th>Executable</th>
                  <th style={{ textAlign: 'right' }}>Private RAM</th>
                  <th style={{ textAlign: 'right' }}>Working Set</th>
                </tr>
              </thead>
              <tbody>
                {processes.map((p) => (
                  <tr key={p.pid}>
                    <td className="mono">{p.pid}</td>
                    <td style={{ fontWeight: 600 }}>{p.name}</td>
                    <td className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)', maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {p.executablePath || 'System / Protected'}
                    </td>
                    <td style={{ textAlign: 'right' }}>{formatBytes(p.privateBytes)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatBytes(p.workingSetBytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}

      {tab === 'sweeper' && (
        <div className="grid-2">
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Empty folder &amp; broken shortcut sweeper</h3>
                <p className="card-subtitle">Find 0-byte empty directories and dead `.lnk` shortcuts in any folder.</p>
              </div>
              <button className="btn-secondary" onClick={runSweeper} disabled={sweeping}>
                <FolderSearch size={14} />
                <span>{sweeping ? 'Scanning…' : 'Scan folder…'}</span>
              </button>
            </div>

            {sweeperItems.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', padding: '12px 0' }}>
                Pick a project or user folder to detect dead shortcuts and empty directories.
              </div>
            ) : (
              <>
                <div style={{ maxHeight: 220, overflowY: 'auto', marginBottom: 12 }}>
                  {sweeperItems.map((it) => (
                    <div key={it.path} style={{ padding: '6px 0', borderBottom: '1px solid var(--border-row)', fontSize: 12 }}>
                      <span className="pill-tag info" style={{ marginRight: 8 }}>{it.kind}</span>
                      <span className="mono">{it.path}</span>
                    </div>
                  ))}
                </div>
                <button className="btn-primary" onClick={cleanSweeper}>
                  <Trash2 size={14} />
                  <span>Move {sweeperItems.length} items to Recycle Bin</span>
                </button>
              </>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Secure file shredder ({settings.shredPasses || 2}-pass)</h3>
                <p className="card-subtitle">Cryptographic random + zero overwrite &amp; unlink for sensitive files.</p>
              </div>
              <button
                className="btn-secondary"
                onClick={async () => {
                  const files = await window.byteClean.pickFiles();
                  if (files.length > 0) setShredTargets(files);
                }}
              >
                <FileWarning size={14} />
                <span>Pick files…</span>
              </button>
            </div>

            {shredTargets.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', padding: '12px 0' }}>
                Select sensitive files (keys, exports, archives) to permanently overwrite before deletion.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="mono" style={{ fontSize: 11.5, color: 'var(--red)', maxHeight: 110, overflowY: 'auto' }}>
                  {shredTargets.map((f) => (
                    <div key={f}>{f}</div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    className="input-text"
                    style={{ flex: 1 }}
                    placeholder="Type SHRED to confirm permanent wipe"
                    value={shredConfirmText}
                    onChange={(e) => setShredConfirmText(e.target.value)}
                  />
                  <button
                    className="btn-danger"
                    disabled={shredConfirmText.trim().toUpperCase() !== 'SHRED' || shredding}
                    onClick={runShred}
                  >
                    <ShieldAlert size={14} />
                    <span>{shredding ? 'Shredding…' : 'Shred permanently'}</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
};
