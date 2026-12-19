import React from 'react';
import {
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Cpu,
  FileText,
  FolderOpen,
  Globe,
  HardDrive,
  HelpCircle,
  Lock,
  MemoryStick,
  RefreshCw,
  Rocket,
  Scan,
  Shield,
  Sparkles,
  Trash2,
  Wrench,
  Zap
} from 'lucide-react';
import { AppSettings, NavTab, OverviewData } from '../types/api';
import { formatBytes, formatTimeAgo } from '../utils/format';
import { HealthGauge } from '../components/HealthGauge';

interface OverviewPageProps {
  overview: OverviewData | null;
  loading: boolean;
  scanning: boolean;
  quickCleaning: boolean;
  boosting: boolean;
  selectedDriveIndex: number;
  onSelectDrive: (idx: number) => void;
  settings: AppSettings;
  onRunSmartScan: () => void;
  onQuickCleanSafe: () => void;
  onQuickBoost: () => void;
  onQuickAnalyzePath: (path: string) => void;
  onNavigate: (tab: NavTab, subTab?: string) => void;
  onOpenHelp: () => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  overview,
  loading,
  scanning,
  quickCleaning,
  boosting,
  selectedDriveIndex,
  onSelectDrive,
  settings,
  onRunSmartScan,
  onQuickCleanSafe,
  onQuickBoost,
  onQuickAnalyzePath,
  onNavigate,
  onOpenHelp
}) => {
  const smart = overview?.smart;
  const drives = overview?.drives ?? [];
  const places = overview?.places ?? [];
  const boost = overview?.boost;
  const activeDrive = drives[selectedDriveIndex] ?? drives[0];

  const queueCategories = (smart?.categories ?? []).slice(0, 4);

  const iconForCategory = (id: string) => {
    if (id === 'browser') return <Globe size={18} />;
    if (id === 'recycle') return <Trash2 size={18} />;
    if (id === 'devcache') return <Sparkles size={18} />;
    return <FileText size={18} />;
  };

  const totalUsed = activeDrive?.usedBytes ?? 0;
  const totalCap = Math.max(1, activeDrive?.totalBytes ?? 1);
  const appsPct = ((activeDrive?.appsBytes ?? 0) / totalCap) * 100;
  const sysPct = ((activeDrive?.systemBytes ?? 0) / totalCap) * 100;
  const personalPct = ((activeDrive?.personalBytes ?? 0) / totalCap) * 100;
  const otherPct = ((activeDrive?.otherBytes ?? 0) / totalCap) * 100;

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">System overview</h1>
          <p className="page-subtitle">
            Roomy-speed disk intelligence, one-click PC boost, temp cleaner, and Windows repair tools.
          </p>
        </div>
        <div className="header-actions">
          {boost && (
            <div className="pill-status" title="Live CPU & RAM load">
              <Cpu size={13} color="var(--indigo)" />
              <span>CPU {boost.cpuUsagePercent}%</span>
              <span style={{ opacity: 0.4 }}>·</span>
              <MemoryStick size={13} color="var(--indigo)" />
              <span>RAM {boost.ramLoadPercent}%</span>
            </div>
          )}
          <div className="pill-status">
            <span className="dot green" />
            <span>{overview?.isAdmin ? 'Admin' : 'Online'}</span>
          </div>
          {!overview?.isAdmin && (
            <button
              className="btn-secondary"
              style={{ padding: '6px 11px', fontSize: 12 }}
              title="Relaunch Byte-Clean with Administrator rights for deep disk repairs"
              onClick={() => window.byteClean.relaunchAsAdmin()}
            >
              <Shield size={13} />
              <span>Run as Admin</span>
            </button>
          )}
          <button className="icon-circle-btn" title="Shortcuts & IT Guide" onClick={onOpenHelp}>
            <HelpCircle size={17} />
          </button>
        </div>
      </div>

      {/* Hero Smart Scan + 1-Click PC Boost Card */}
      <section className="hero-banner">
        <div className="hero-left">
          <div className="hero-tag">
            <Scan size={12} />
            <span>SMART SCAN &amp; TURBO BOOST</span>
          </div>
          <h2 className="hero-title">
            {loading && !smart
              ? 'Scanning system junk…'
              : `Reclaim up to ${formatBytes(smart?.totalReclaimableBytes ?? 0)}`}
          </h2>
          <p className="hero-desc">
            Clean temporary leftovers in under a second, trim bloated RAM, stop background bloatware, or inspect disks with Roomy&apos;s treemap.
          </p>
          <div className="hero-actions">
            <button className="btn-hero" disabled={scanning} onClick={onRunSmartScan}>
              {scanning && <RefreshCw size={15} className="spin" />}
              <span>{scanning ? 'Scanning PC…' : 'Run smart scan'}</span>
            </button>
            <button
              className="btn-hero"
              style={{ background: 'rgba(255,255,255,0.16)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.28)' }}
              disabled={boosting}
              onClick={onQuickBoost}
            >
              <Rocket size={15} />
              <span>{boosting ? 'Boosting…' : '1-Click Boost PC'}</span>
            </button>
            <span className="hero-meta">
              <Clock size={14} />
              <span>Last scan: {formatTimeAgo(smart?.scannedAtIso ?? null)}</span>
            </span>
          </div>
        </div>

        <HealthGauge score={smart?.healthScore ?? 86} label={smart?.healthLabel ?? 'Good'} />
      </section>

      {/* Roomy-style Quick Disk & Folder Launchpad */}
      <section className="card" style={{ padding: '14px 18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
          <div>
            <h3 className="card-title" style={{ fontSize: 15 }}>Quick disk &amp; folder analyzer (Roomy mode)</h3>
            <p className="card-subtitle">Click any drive or folder to immediately scan &amp; open the interactive squarified treemap, dev junk, and duplicates.</p>
          </div>
          <button
            className="btn-primary"
            style={{ padding: '7px 13px', fontSize: 12.5 }}
            onClick={async () => {
              const picked = await window.byteClean.pickFolder();
              if (picked) onQuickAnalyzePath(picked);
            }}
          >
            <FolderOpen size={14} />
            <span>Scan custom folder…</span>
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {drives.map((d) => (
            <button
              key={d.name}
              className="btn-secondary"
              style={{ padding: '7px 12px', fontSize: 12.5 }}
              onClick={() => onQuickAnalyzePath(`${d.name}\\`)}
            >
              <HardDrive size={14} color="var(--indigo)" />
              <span>
                {d.label} ({d.name}) · {formatBytes(d.usedBytes, 0)} / {formatBytes(d.totalBytes, 0)}
              </span>
            </button>
          ))}
          {places.map((p) => (
            <button
              key={p.id}
              className="btn-secondary"
              style={{ padding: '7px 12px', fontSize: 12.5 }}
              onClick={() => onQuickAnalyzePath(p.path)}
            >
              <FolderOpen size={14} color="var(--brand-steel)" />
              <span>{p.name}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Two-Column Middle */}
      <div className="grid-2">
        {/* Cleanup Queue */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="card-header">
            <div>
              <h3 className="card-title">Cleanup queue</h3>
              <p className="card-subtitle">Results from your last scan</p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="badge-soft">{formatBytes(smart?.totalReclaimableBytes ?? 0)} recoverable</span>
              {(smart?.totalReclaimableBytes ?? 0) > 0 && (
                <button
                  className="btn-primary"
                  style={{ padding: '5px 11px', fontSize: 12 }}
                  disabled={quickCleaning}
                  onClick={onQuickCleanSafe}
                >
                  <Trash2 size={13} />
                  <span>{quickCleaning ? 'Cleaning…' : 'Clean safe items'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="queue-list">
            {(queueCategories.length > 0
              ? queueCategories
              : [
                  { id: 'temp', name: 'Temporary files', subtitle: 'System and app leftovers', size: 0 },
                  { id: 'browser', name: 'Browser cache', subtitle: 'Cached images and website files', size: 0 },
                  { id: 'recycle', name: 'Recycle Bin', subtitle: "Files you've already deleted", size: 0 }
                ]
            ).map((cat) => (
              <div key={cat.id} className="queue-row" onClick={() => onNavigate('smart', cat.id)}>
                <div className="queue-left">
                  <div className="queue-icon">{iconForCategory(cat.id)}</div>
                  <div>
                    <div className="queue-name">{cat.name}</div>
                    <div className="queue-desc">{cat.subtitle}</div>
                  </div>
                </div>
                <div className="queue-right">
                  <span>{formatBytes(cat.size)}</span>
                  <ChevronRight size={16} color="var(--text-muted)" />
                </div>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 'auto', paddingTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
            <button className="link-btn" onClick={() => onNavigate('smart')}>
              Review all categories
            </button>
          </div>
        </section>

        {/* Storage Overview */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="card-header">
            <div>
              <h3 className="card-title">Storage overview</h3>
            </div>
            {drives.length > 0 && (
              <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                <select
                  className="badge-neutral"
                  style={{ paddingRight: 26, appearance: 'none', cursor: 'pointer' }}
                  value={selectedDriveIndex}
                  onChange={(e) => onSelectDrive(Number(e.target.value))}
                  aria-label="Select drive"
                >
                  {drives.map((d, idx) => (
                    <option key={d.name} value={idx}>
                      {d.label} ({d.name})
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={13}
                  style={{ position: 'absolute', right: 8, pointerEvents: 'none', color: 'var(--text-secondary)' }}
                />
              </div>
            )}
          </div>

          <div className="storage-summary">
            <div className="storage-used">
              {formatBytes(totalUsed, 0)}{' '}
              <span>/ {formatBytes(activeDrive?.totalBytes ?? 0, 0)} used</span>
            </div>
            <div className="storage-free">{formatBytes(activeDrive?.freeBytes ?? 0, 0)} free</div>
          </div>

          <div className="seg-bar" role="img" aria-label="Storage breakdown bar">
            <div className="seg-part" style={{ width: `${Math.max(2, appsPct)}%`, background: 'var(--indigo)' }} />
            <div className="seg-part" style={{ width: `${Math.max(2, sysPct)}%`, background: '#7c6ff6' }} />
            <div className="seg-part" style={{ width: `${Math.max(2, personalPct)}%`, background: '#c4bdfd' }} />
            <div className="seg-part" style={{ width: `${Math.max(2, otherPct)}%`, background: '#cbd5e1' }} />
          </div>

          <div className="legend-list">
            <div className="legend-row">
              <div className="legend-left">
                <span className="legend-swatch" style={{ background: 'var(--indigo)' }} />
                <span>Apps</span>
              </div>
              <span className="legend-val">{formatBytes(activeDrive?.appsBytes ?? 0, 0)}</span>
            </div>
            <div className="legend-row">
              <div className="legend-left">
                <span className="legend-swatch" style={{ background: '#7c6ff6' }} />
                <span>System</span>
              </div>
              <span className="legend-val">{formatBytes(activeDrive?.systemBytes ?? 0, 0)}</span>
            </div>
            <div className="legend-row">
              <div className="legend-left">
                <span className="legend-swatch" style={{ background: '#c4bdfd' }} />
                <span>Personal files</span>
              </div>
              <span className="legend-val">{formatBytes(activeDrive?.personalBytes ?? 0, 0)}</span>
            </div>
            <div className="legend-row">
              <div className="legend-left">
                <span className="legend-swatch" style={{ background: '#cbd5e1' }} />
                <span>Other</span>
              </div>
              <span className="legend-val">{formatBytes(activeDrive?.otherBytes ?? 0, 0)}</span>
            </div>
          </div>

          <div style={{ marginTop: 'auto', paddingTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
            <button
              className="link-btn"
              onClick={() => (activeDrive ? onQuickAnalyzePath(`${activeDrive.name}\\`) : onNavigate('analyzer'))}
            >
              <span>Explore in treemap</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </section>
      </div>

      {/* Advanced & Repair Tools Grid */}
      <section>
        <div className="section-header">
          <div>
            <h3 className="section-title">Performance, repair &amp; IT tools</h3>
            <p className="section-sub">
              Boost speed, repair disk/OS issues, manage startup, and protect privacy.
            </p>
          </div>
          <button className="link-btn" onClick={() => onNavigate('it-tools')}>
            <span>Open repair &amp; IT suite</span>
            <ArrowRight size={14} />
          </button>
        </div>

        <div className="grid-4">
          <button className="tool-card" onClick={() => onNavigate('boost')}>
            <div className="tool-card-top">
              <div className="tool-icon indigo"><Rocket size={18} /></div>
              <ArrowRight size={15} color="var(--text-muted)" />
            </div>
            <div className="tool-name">1-Click PC Boost</div>
            <div className="tool-desc">Trim RAM, stop bloat apps, and boost responsiveness.</div>
            <div className="tool-foot">
              <span className="dot indigo" />
              <span>{boost ? `${boost.stoppableProcesses.length} apps tunable` : 'RAM & CPU turbo'}</span>
            </div>
          </button>

          <button className="tool-card" onClick={() => onNavigate('it-tools')}>
            <div className="tool-card-top">
              <div className="tool-icon navy"><Wrench size={18} /></div>
              <ArrowRight size={15} color="var(--text-muted)" />
            </div>
            <div className="tool-name">Disk repair &amp; benchmark</div>
            <div className="tool-desc">CHKDSK, SFC, DISM, TRIM, speed test &amp; SMART health.</div>
            <div className="tool-foot">
              <span className="dot green" />
              <span>Troubleshooter ready</span>
            </div>
          </button>

          <button className="tool-card" onClick={() => onNavigate('startup')}>
            <div className="tool-card-top">
              <div className="tool-icon amber"><Zap size={18} /></div>
              <ArrowRight size={15} color="var(--text-muted)" />
            </div>
            <div className="tool-name">Startup manager</div>
            <div className="tool-desc">Disable heavy apps that slow down sign-in.</div>
            <div className="tool-foot">
              <span className="dot amber" />
              <span>{overview?.startupHighImpact ?? 0} high-impact apps</span>
            </div>
          </button>

          <button className="tool-card" onClick={() => onNavigate('analyzer', 'dupes')}>
            <div className="tool-card-top">
              <div className="tool-icon violet"><Copy size={18} /></div>
              <ArrowRight size={15} color="var(--text-muted)" />
            </div>
            <div className="tool-name">Dev junk &amp; dupes</div>
            <div className="tool-desc">Clean `node_modules`, `target`, and exact duplicate copies.</div>
            <div className="tool-foot">
              <span className="dot indigo" />
              <span>3-pass SHA-256 engine</span>
            </div>
          </button>
        </div>
      </section>

      <footer className="overview-footer">
        <div className="overview-footer-left">
          <Lock size={13} />
          <span>100% local execution · Safe Recycle Bin {settings.useRecycleBin ? 'ON' : 'OFF'} · Ctrl+K Quick Jump</span>
        </div>
        <div className="overview-footer-right">
          <Calendar size={13} />
          <span>
            {settings.scheduleEnabled
              ? `Next scheduled scan: ${settings.scheduleDay}, ${settings.scheduleTime}`
              : 'Scheduled scans paused'}
          </span>
          <span>·</span>
          <button className="link-btn" onClick={() => onNavigate('settings')}>
            Manage
          </button>
        </div>
      </footer>
    </>
  );
};
