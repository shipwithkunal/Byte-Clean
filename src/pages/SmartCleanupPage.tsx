import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  FolderOpen,
  Lock,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2
} from 'lucide-react';
import { AppSettings, CleanActionResult, SmartScanResult } from '../types/api';
import { formatBytes, formatCount } from '../utils/format';

interface SmartCleanupPageProps {
  smartData: SmartScanResult | null;
  focusCategoryId?: string | null;
  settings: AppSettings;
  onRescan: () => Promise<void>;
  onCleaned: (res: CleanActionResult, detail: string) => Promise<void>;
}

export const SmartCleanupPage: React.FC<SmartCleanupPageProps> = ({
  smartData,
  focusCategoryId,
  onRescan,
  onCleaned
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeCat, setActiveCat] = useState<string>(focusCategoryId || 'all');
  const [cleaning, setCleaning] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [useRecycleBin, setUseRecycleBin] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lastResult, setLastResult] = useState<CleanActionResult | null>(null);
  const [pendingAdminIds, setPendingAdminIds] = useState<string[]>([]);

  useEffect(() => {
    if (focusCategoryId) setActiveCat(focusCategoryId);
  }, [focusCategoryId]);

  useEffect(() => {
    if (!smartData) return;
    const defaults = new Set<string>();
    for (const cat of smartData.categories) {
      for (const item of cat.items) {
        if (item.selectedByDefault) defaults.add(item.id);
      }
    }
    setSelectedIds(defaults);
  }, [smartData]);

  const categories = smartData?.categories ?? [];

  const visibleItems = useMemo(() => {
    const src = activeCat === 'all' ? categories : categories.filter((c) => c.id === activeCat);
    return src.flatMap((c) => c.items.map((item) => ({ ...item, catName: c.name })));
  }, [categories, activeCat]);

  const selectedItems = useMemo(() => {
    const all = categories.flatMap((c) => c.items);
    return all.filter((i) => selectedIds.has(i.id));
  }, [categories, selectedIds]);

  const selectedBytes = useMemo(
    () => selectedItems.reduce((sum, i) => sum + i.size, 0),
    [selectedItems]
  );

  const selectedNeedsAdmin = useMemo(
    () => selectedItems.filter((i) => i.requiresAdmin).map((i) => i.id),
    [selectedItems]
  );

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleVisibleAll = () => {
    const allSelected = visibleItems.length > 0 && visibleItems.every((i) => selectedIds.has(i.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const i of visibleItems) {
        if (allSelected) next.delete(i.id);
        else next.add(i.id);
      }
      return next;
    });
  };

  const handleScan = async () => {
    setScanning(true);
    setLastResult(null);
    setPendingAdminIds([]);
    try {
      await onRescan();
    } finally {
      setScanning(false);
    }
  };

  const executeClean = async (elevated = false) => {
    setConfirmOpen(false);
    setCleaning(true);
    try {
      const ids = Array.from(selectedIds);
      const res = elevated
        ? await window.byteClean.cleanAsAdmin(ids, useRecycleBin)
        : await window.byteClean.invokeEngine<CleanActionResult>('smart_clean', {
            itemIds: ids,
            useRecycleBin
          });

      setLastResult(res);
      setPendingAdminIds(res.needsAdminIds ?? []);
      await onCleaned(res, `Smart Cleanup (${ids.length} locations${elevated ? ', Elevated' : ''})`);
    } finally {
      setCleaning(false);
    }
  };

  const cleanPendingAsAdmin = async () => {
    if (pendingAdminIds.length === 0) return;
    setCleaning(true);
    try {
      const res = await window.byteClean.cleanAsAdmin(pendingAdminIds, useRecycleBin);
      setLastResult(res);
      setPendingAdminIds(res.needsAdminIds ?? []);
      await onCleaned(res, `Elevated Smart Cleanup (${pendingAdminIds.length} system items)`);
    } finally {
      setCleaning(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Smart cleanup</h1>
          <p className="page-subtitle">
            Clean temporary files, browser caches, Prefetch, Windows Update leftovers, dev caches, and Recycle Bin.
          </p>
        </div>
        <div className="header-actions">
          <button className="btn-secondary" onClick={handleScan} disabled={scanning || cleaning}>
            <RefreshCw size={15} className={scanning ? 'spin' : ''} />
            <span>{scanning ? 'Scanning…' : 'Rescan PC'}</span>
          </button>
        </div>
      </div>

      {lastResult && (
        <div
          className={`card ${
            lastResult.freedBytes > 0 || lastResult.removedCount > 0 ? 'card-banner-success' : 'card-banner-warn'
          }`}
          style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
              {lastResult.removedCount > 0 ? <ShieldCheck size={18} /> : <AlertTriangle size={18} />}
              <span>
                Cleaned {formatBytes(lastResult.freedBytes)} ({formatCount(lastResult.removedCount)} files removed)
              </span>
            </div>

            {pendingAdminIds.length > 0 && (
              <button className="btn-primary" style={{ padding: '6px 12px', fontSize: 12.5 }} onClick={cleanPendingAsAdmin} disabled={cleaning}>
                <Shield size={13} />
                <span>Clean {pendingAdminIds.length} System/Admin Items (UAC)</span>
              </button>
            )}
          </div>

          <div style={{ fontSize: 12.5, opacity: 0.92 }}>
            {(lastResult.skippedInUseCount ?? 0) > 0 && (
              <span>
                · {formatCount(lastResult.skippedInUseCount ?? 0)} remaining files are currently locked in use by open apps (e.g. IDE, Chrome, Windows).{' '}
              </span>
            )}
            {(lastResult.accessDeniedCount ?? 0) > 0 && (
              <span>
                · {formatCount(lastResult.accessDeniedCount ?? 0)} protected system files need Administrator permission (click &ldquo;Clean System/Admin Items (UAC)&rdquo;).
              </span>
            )}
          </div>
        </div>
      )}

      {/* Category Filter Chips */}
      <div className="chip-row">
        <button
          className={`chip-btn ${activeCat === 'all' ? 'active' : ''}`}
          onClick={() => setActiveCat('all')}
        >
          <span>All categories</span>
          <span>{formatBytes(smartData?.totalReclaimableBytes ?? 0)}</span>
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            className={`chip-btn ${activeCat === c.id ? 'active' : ''}`}
            onClick={() => setActiveCat(c.id)}
          >
            <span>{c.name}</span>
            <span>{formatBytes(c.size)}</span>
          </button>
        ))}
      </div>

      <section className="card" style={{ padding: '14px 18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 10 }}>
          <button className="btn-secondary" onClick={toggleVisibleAll}>
            {visibleItems.length > 0 && visibleItems.every((i) => selectedIds.has(i.id)) ? (
              <CheckSquare size={15} />
            ) : (
              <Square size={15} />
            )}
            <span>Toggle all visible ({visibleItems.length})</span>
          </button>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={useRecycleBin}
              onChange={(e) => setUseRecycleBin(e.target.checked)}
            />
            <span>Recycle Dev Caches (Temp &amp; browser caches clean fast directly)</span>
          </label>
        </div>

        {visibleItems.length === 0 ? (
          <div style={{ padding: '44px 16px', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <Sparkles size={32} style={{ marginBottom: 8, opacity: 0.6 }} />
            <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>All clean in this category</div>
            <div style={{ fontSize: 13 }}>No reclaimable leftovers detected here.</div>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 38 }}></th>
                <th>Item</th>
                <th>Category</th>
                <th>Access / Safety</th>
                <th>Files</th>
                <th style={{ textAlign: 'right' }}>Size</th>
                <th style={{ width: 60 }}></th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((item) => (
                <tr key={item.id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={selectedIds.has(item.id)}
                      onChange={() => toggleItem(item.id)}
                    />
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{item.name}</div>
                    <div className="mono" style={{ color: 'var(--text-secondary)', fontSize: 11.5 }}>{item.path}</div>
                  </td>
                  <td>{item.catName}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span className={`pill-tag ${item.safety === 'Safe' ? 'safe' : 'moderate'}`}>
                        {item.safety}
                      </span>
                      {item.requiresAdmin && (
                        <span className="pill-tag info" title="Requires Administrator (UAC) to inspect & delete">
                          <Lock size={11} />
                          <span>Admin UAC</span>
                        </span>
                      )}
                    </div>
                  </td>
                  <td>{item.requiresAdmin && item.fileCount === 0 ? 'Locked' : formatCount(item.fileCount)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>
                    {item.requiresAdmin && item.size === 0 ? 'Admin' : formatBytes(item.size)}
                  </td>
                  <td>
                    {!item.path.startsWith('shell:') && (
                      <button
                        className="btn-secondary"
                        style={{ padding: '4px 8px' }}
                        title="Open folder"
                        onClick={() => window.byteClean.invokeEngine('open_path', { path: item.path.replace(/\*.*$/, '') })}
                      >
                        <FolderOpen size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <div className="sticky-bar">
        <div style={{ fontSize: 13.5 }}>
          <strong>{formatBytes(selectedBytes)}</strong> selected across{' '}
          <strong>{selectedIds.size}</strong> locations
          {selectedNeedsAdmin.length > 0 && (
            <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--indigo)', fontWeight: 600 }}>
              ({selectedNeedsAdmin.length} need Admin UAC)
            </span>
          )}
        </div>
        <button
          className="btn-primary"
          disabled={selectedIds.size === 0 || cleaning}
          onClick={() => setConfirmOpen(true)}
        >
          <Trash2 size={15} />
          <span>{cleaning ? 'Cleaning…' : 'Clean selected items'}</span>
        </button>
      </div>

      {confirmOpen && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <h3 style={{ marginTop: 0 }}>Confirm Smart Cleanup</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: 13.5, lineHeight: 1.55 }}>
              Byte-Clean will clean <strong>{selectedIds.size}</strong> selected locations (
              <strong>{formatBytes(selectedBytes)}</strong>), deleting unlocked files in parallel and safely skipping any files currently locked by running programs.
            </p>
            {selectedNeedsAdmin.length > 0 && (
              <div className="card-subtle" style={{ fontSize: 12.5, marginTop: 10 }}>
                <strong>{selectedNeedsAdmin.length}</strong> selected system folder(s) (`Windows Temp`, `Prefetch`, `CBS Logs`, `Windows Update`) require Administrator rights. Choose <strong>Elevate &amp; Clean (UAC)</strong> to delete them too.
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
              <button className="btn-secondary" onClick={() => setConfirmOpen(false)}>
                Cancel
              </button>
              {selectedNeedsAdmin.length > 0 ? (
                <>
                  <button className="btn-secondary" onClick={() => executeClean(false)}>
                    Clean User Items Only
                  </button>
                  <button className="btn-primary" onClick={() => executeClean(true)}>
                    <Shield size={14} />
                    <span>Elevate &amp; Clean All (UAC)</span>
                  </button>
                </>
              ) : (
                <button className="btn-primary" onClick={() => executeClean(false)}>
                  Confirm clean
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
