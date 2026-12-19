import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  FolderOpen,
  RefreshCw,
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
  settings,
  onRescan,
  onCleaned
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeCat, setActiveCat] = useState<string>(focusCategoryId || 'all');
  const [cleaning, setCleaning] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [useRecycleBin, setUseRecycleBin] = useState(settings.useRecycleBin);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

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

  const selectedBytes = useMemo(() => {
    let sum = 0;
    for (const c of categories) {
      for (const i of c.items) {
        if (selectedIds.has(i.id)) sum += i.size;
      }
    }
    return sum;
  }, [categories, selectedIds]);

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
    setBannerMsg(null);
    try {
      await onRescan();
    } finally {
      setScanning(false);
    }
  };

  const executeClean = async () => {
    setConfirmOpen(false);
    setCleaning(true);
    try {
      const ids = Array.from(selectedIds);
      const res = await window.byteClean.invokeEngine<CleanActionResult>('smart_clean', {
        itemIds: ids,
        useRecycleBin
      });
      await onCleaned(res, `Smart Cleanup (${ids.length} locations)`);
      setBannerMsg(
        `Cleaned ${formatBytes(res.freedBytes)} (${formatCount(res.removedCount)} items ${
          res.usedRecycleBin ? 'moved to Recycle Bin' : 'permanently removed'
        }).`
      );
      await onRescan();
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
            Inspect temporary files, browser caches, dev package caches, and Recycle Bin items before cleaning.
          </p>
        </div>
        <div className="header-actions">
          <button className="btn-secondary" onClick={handleScan} disabled={scanning}>
            <RefreshCw size={15} />
            <span>{scanning ? 'Scanning…' : 'Rescan PC'}</span>
          </button>
        </div>
      </div>

      {bannerMsg && (
        <div className="card card-banner-success" style={{ padding: '12px 16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
            <ShieldCheck size={17} />
            <span>{bannerMsg}</span>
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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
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
            <span>Move to Recycle Bin (Safe undo)</span>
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
                <th>Safety</th>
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
                    <span className={`pill-tag ${item.safety === 'Safe' ? 'safe' : 'moderate'}`}>
                      {item.safety}
                    </span>
                  </td>
                  <td>{formatCount(item.fileCount)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatBytes(item.size)}</td>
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
        </div>
        <button
          className={useRecycleBin ? 'btn-primary' : 'btn-danger'}
          disabled={selectedIds.size === 0 || cleaning}
          onClick={() => setConfirmOpen(true)}
        >
          <Trash2 size={15} />
          <span>
            {cleaning
              ? 'Cleaning…'
              : useRecycleBin
              ? 'Move selected to Recycle Bin'
              : 'Permanently delete selected'}
          </span>
        </button>
      </div>

      {confirmOpen && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <h3 style={{ marginTop: 0 }}>Confirm cleanup</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: 13.5, lineHeight: 1.5 }}>
              Byte-Clean will {useRecycleBin ? 'move' : 'permanently delete'}{' '}
              <strong>{formatBytes(selectedBytes)}</strong> from <strong>{selectedIds.size}</strong>{' '}
              locations. {useRecycleBin ? 'You can restore files from the Windows Recycle Bin.' : 'This action cannot be undone.'}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
              <button className="btn-secondary" onClick={() => setConfirmOpen(false)}>
                Cancel
              </button>
              <button className={useRecycleBin ? 'btn-primary' : 'btn-danger'} onClick={executeClean}>
                Confirm clean
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
