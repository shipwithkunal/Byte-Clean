import React from 'react';
import {
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  FileText,
  Globe,
  HelpCircle,
  Lock,
  Package,
  RefreshCw,
  Scan,
  Shield,
  Trash2,
  Zap
} from 'lucide-react';
import { AppSettings, NavTab, OverviewData } from '../types/api';
import { formatBytes, formatTimeAgo } from '../utils/format';
import { HealthGauge } from '../components/HealthGauge';

interface OverviewPageProps {
  overview: OverviewData | null;
  loading: boolean;
  scanning: boolean;
  selectedDriveIndex: number;
  onSelectDrive: (idx: number) => void;
  settings: AppSettings;
  onRunSmartScan: () => void;
  onNavigate: (tab: NavTab, subTab?: string) => void;
  onOpenHelp: () => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  overview,
  loading,
  scanning,
  selectedDriveIndex,
  onSelectDrive,
  settings,
  onRunSmartScan,
  onNavigate,
  onOpenHelp
}) => {
  const smart = overview?.smart;
  const drives = overview?.drives ?? [];
  const activeDrive = drives[selectedDriveIndex] ?? drives[0];

  const queueCategories = (smart?.categories ?? []).filter((c) =>
    ['temp', 'browser', 'recycle'].includes(c.id)
  );

  const iconForCategory = (id: string) => {
    if (id === 'browser') return <Globe size={18} />;
    if (id === 'recycle') return <Trash2 size={18} />;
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
            Check your PC&apos;s health, reclaim space, and keep startup fast.
          </p>
        </div>
        <div className="header-actions">
          <div className="pill-status">
            <span className="dot green" />
            <span>Device online</span>
          </div>
          {overview?.isAdmin && (
            <div className="pill-status" title="Running with Administrator privileges">
              <span className="dot indigo" />
              <span>Admin</span>
            </div>
          )}
          <button
            className="icon-circle-btn"
            title="Shortcuts & IT Guide"
            onClick={onOpenHelp}
          >
            <HelpCircle size={17} />
          </button>
        </div>
      </div>

      {/* Hero Smart Scan Card */}
      <section className="hero-banner">
        <div className="hero-left">
          <div className="hero-tag">
            <Scan size={12} />
            <span>SMART SCAN</span>
          </div>
          <h2 className="hero-title">
            {loading && !smart
              ? 'Scanning system junk…'
              : `Reclaim up to ${formatBytes(smart?.totalReclaimableBytes ?? 0)}`}
          </h2>
          <p className="hero-desc">
            Review temporary files, browser cache, developer leftovers, and other junk before removing it safely.
          </p>
          <div className="hero-actions">
            <button
              className="btn-hero"
              disabled={scanning}
              onClick={onRunSmartScan}
            >
              {scanning && <RefreshCw size={15} className="spin" />}
              <span>{scanning ? 'Scanning PC…' : 'Run smart scan'}</span>
            </button>
            <span className="hero-meta">
              <Clock size={14} />
              <span>Last scan: {formatTimeAgo(smart?.scannedAtIso ?? null)}</span>
            </span>
          </div>
        </div>

        <HealthGauge
          score={smart?.healthScore ?? 86}
          label={smart?.healthLabel ?? 'Good'}
        />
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
            <span className="badge-soft">
              {formatBytes(smart?.totalReclaimableBytes ?? 0)} recoverable
            </span>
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
              <div
                key={cat.id}
                className="queue-row"
                onClick={() => onNavigate('smart', cat.id)}
              >
                <div className="queue-left">
                  <div className="queue-icon">{iconForCategory(cat.id)}</div>
                  <div>
                    <div className="queue-name">{cat.name}</div>
                    <div className="queue-desc">{cat.subtitle}</div>
                  </div>
                </div>
                <div className="queue-right">
                  <span>{formatBytes(cat.size)}</span>
                  <ChevronRight size={16} color="#94a3b8" />
                </div>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 'auto', paddingTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
            <button className="link-btn" onClick={() => onNavigate('smart')}>
              Review results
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
            <div className="storage-free">
              {formatBytes(activeDrive?.freeBytes ?? 0, 0)} free
            </div>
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

          <div style={{ marginTop: 'auto', paddingTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
            <button className="link-btn" onClick={() => onNavigate('analyzer')}>
              <span>Analyze disk</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </section>
      </div>

      {/* Advanced Tools Grid */}
      <section>
        <div className="section-header">
          <div>
            <h3 className="section-title">Advanced tools</h3>
            <p className="section-sub">
              Fine-tune what runs, what stays, and what gets removed.
            </p>
          </div>
          <button className="link-btn" onClick={() => onNavigate('it-tools')}>
            <span>View all tools</span>
            <ArrowRight size={14} />
          </button>
        </div>

        <div className="grid-4">
          <button className="tool-card" onClick={() => onNavigate('startup')}>
            <div className="tool-card-top">
              <div className="tool-icon amber">
                <Zap size={18} />
              </div>
              <ArrowRight size={15} color="#94a3b8" />
            </div>
            <div className="tool-name">Startup manager</div>
            <div className="tool-desc">Disable apps that slow down sign-in.</div>
            <div className="tool-foot">
              <span className="dot amber" />
              <span>{overview?.startupHighImpact ?? 0} high-impact apps</span>
            </div>
          </button>

          <button className="tool-card" onClick={() => onNavigate('analyzer', 'dupes')}>
            <div className="tool-card-top">
              <div className="tool-icon indigo">
                <Copy size={18} />
              </div>
              <ArrowRight size={15} color="#94a3b8" />
            </div>
            <div className="tool-name">Duplicate finder</div>
            <div className="tool-desc">Find matching files before deleting.</div>
            <div className="tool-foot">
              <span className="dot indigo" />
              <span>3-pass SHA-256 scan</span>
            </div>
          </button>

          <button className="tool-card" onClick={() => onNavigate('privacy')}>
            <div className="tool-card-top">
              <div className="tool-icon green">
                <Shield size={18} />
              </div>
              <ArrowRight size={15} color="#94a3b8" />
            </div>
            <div className="tool-name">Privacy cleanup</div>
            <div className="tool-desc">Clear browsing traces and cookies.</div>
            <div className="tool-foot">
              <span className="dot green" />
              <span>Choose what to keep</span>
            </div>
          </button>

          <button className="tool-card" onClick={() => onNavigate('uninstaller')}>
            <div className="tool-card-top">
              <div className="tool-icon violet">
                <Package size={18} />
              </div>
              <ArrowRight size={15} color="#94a3b8" />
            </div>
            <div className="tool-name">App uninstaller</div>
            <div className="tool-desc">Find and remove apps you don&apos;t use.</div>
            <div className="tool-foot">
              <span className="dot indigo" />
              <span>Sort by size or date</span>
            </div>
          </button>
        </div>
      </section>

      <footer className="overview-footer">
        <div className="overview-footer-left">
          <Lock size={13} />
          <span>Scans run locally on this PC · Safe Recycle Bin mode {settings.useRecycleBin ? 'ON' : 'OFF'}</span>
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
            Manage schedule
          </button>
        </div>
      </footer>
    </>
  );
};
