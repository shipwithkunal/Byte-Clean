import React, { useEffect, useMemo, useState } from 'react';
import { FolderOpen, Package, RefreshCw, Search, Trash2 } from 'lucide-react';
import { CleanActionResult, InstalledApp } from '../types/api';
import { formatBytes } from '../utils/format';

interface AppUninstallerPageProps {
  onLogged: (action: string, detail: string) => Promise<void>;
  onCleaned: (res: CleanActionResult, detail: string) => Promise<void>;
}

export const AppUninstallerPage: React.FC<AppUninstallerPageProps> = ({ onLogged, onCleaned }) => {
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [leftovers, setLeftovers] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'size' | 'name' | 'date'>('size');
  const [showLeftovers, setShowLeftovers] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const list = await window.byteClean.invokeEngine<InstalledApp[]>('apps_list', { includeSystem: false });
      setApps(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const scanLeftovers = async () => {
    setShowLeftovers(true);
    const dirs = await window.byteClean.invokeEngine<string[]>('apps_leftovers');
    setLeftovers(dirs);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q
      ? apps.filter(
          (a) =>
            a.name.toLowerCase().includes(q) ||
            a.publisher.toLowerCase().includes(q) ||
            a.version.toLowerCase().includes(q)
        )
      : apps;
    return [...base].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'date') return (b.installDate || '').localeCompare(a.installDate || '');
      return b.estimatedSizeBytes - a.estimatedSizeBytes;
    });
  }, [apps, query, sortBy]);

  const handleUninstall = async (app: InstalledApp) => {
    setNotice(null);
    const res = await window.byteClean.invokeEngine<{ started: boolean; message: string }>('apps_uninstall', {
      appId: app.id
    });
    setNotice(res.message);
    if (res.started) {
      await onLogged('Launched uninstaller', `${app.name} (${app.version || 'N/A'})`);
    }
  };

  const recycleLeftover = async (dirPath: string) => {
    const res = await window.byteClean.invokeEngine<CleanActionResult>('trash_paths', {
      paths: [dirPath],
      useRecycleBin: true
    });
    await onCleaned(res, `Orphan AppData cleanup: ${dirPath}`);
    setLeftovers((prev) => prev.filter((p) => p !== dirPath));
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">App uninstaller</h1>
          <p className="page-subtitle">
            Browse installed desktop programs sorted by size or install date, and detect leftover AppData folders.
          </p>
        </div>
        <div className="header-actions">
          <button className="btn-secondary" onClick={scanLeftovers}>
            <Package size={15} />
            <span>Scan AppData leftovers</span>
          </button>
          <button className="btn-secondary" onClick={load} disabled={loading}>
            <RefreshCw size={15} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="card card-banner-info" style={{ padding: '10px 16px', fontSize: 13 }}>
          {notice}
        </div>
      )}

      {showLeftovers && (
        <div className="card" style={{ padding: '14px 18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div>
              <h3 className="card-title">Potential orphan AppData folders ({leftovers.length})</h3>
              <p className="card-subtitle">Review carefully before moving to Recycle Bin; portable apps may store data here.</p>
            </div>
            <button className="btn-secondary" onClick={() => setShowLeftovers(false)}>Hide</button>
          </div>
          {leftovers.length === 0 ? (
            <div style={{ color: 'var(--text-secondary)', fontSize: 13 }}>No unlinked AppData folders detected.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
              {leftovers.map((dir) => (
                <div key={dir} className="card-subtle" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 8px' }}>
                  <span className="mono" style={{ fontSize: 12 }}>{dir}</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="btn-secondary"
                      style={{ padding: '4px 8px' }}
                      onClick={() => window.byteClean.invokeEngine('open_path', { path: dir })}
                    >
                      <FolderOpen size={13} />
                    </button>
                    <button
                      className="btn-danger"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      onClick={() => recycleLeftover(dir)}
                    >
                      <Trash2 size={13} />
                      <span>Recycle</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="card" style={{ padding: '14px 18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div style={{ position: 'relative', minWidth: 280 }}>
            <Search size={14} style={{ position: 'absolute', left: 11, top: 11, color: '#94a3b8' }} />
            <input
              className="input-text"
              style={{ paddingLeft: 32, width: '100%' }}
              placeholder={`Search ${apps.length} installed apps…`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>Sort by:</span>
            <select
              className="select-input"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'size' | 'name' | 'date')}
            >
              <option value="size">Largest size</option>
              <option value="name">Name (A–Z)</option>
              <option value="date">Install date</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-secondary)' }}>Enumerating Windows Uninstall Registry…</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Application</th>
                <th>Publisher</th>
                <th>Version</th>
                <th>Installed</th>
                <th style={{ textAlign: 'right' }}>Est. Size</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((app) => (
                <tr key={app.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{app.name}</div>
                    {app.installLocation && (
                      <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{app.installLocation}</div>
                    )}
                  </td>
                  <td>{app.publisher}</td>
                  <td>{app.version || '—'}</td>
                  <td>{app.installDate || '—'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>
                    {app.estimatedSizeBytes > 0 ? formatBytes(app.estimatedSizeBytes) : '—'}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      className="btn-secondary"
                      style={{ padding: '5px 10px', fontSize: 12 }}
                      onClick={() => handleUninstall(app)}
                    >
                      Uninstall
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
};
