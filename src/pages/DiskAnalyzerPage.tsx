import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  Code2,
  Copy,
  FileSearch,
  FolderOpen,
  FolderTree,
  HardDrive,
  Home,
  LayoutGrid,
  List,
  RefreshCw,
  Trash2,
  XCircle
} from 'lucide-react';
import {
  AppSettings,
  CleanActionResult,
  DevJunkItem,
  DriveOverview,
  DuplicateGroup,
  FileCategory,
  FolderView,
  LargeOrStaleFile,
  ScanProgressPayload,
  ScanSummary,
  TreemapTile,
  UserPlace
} from '../types/api';
import { formatBytes, formatCount } from '../utils/format';
import { CATEGORY_COLORS, TreemapCanvas } from '../components/TreemapCanvas';

import { isDarkTheme, resolveThemeMode } from '../utils/theme';

type AnalyzerTab = 'treemap' | 'list' | 'junk' | 'dupes' | 'large';

interface DiskAnalyzerPageProps {
  drives: DriveOverview[];
  places?: UserPlace[];
  settings: AppSettings;
  initialSubTab?: string | null;
  initialScanPath?: string | null;
  onConsumeScanPath?: () => void;
  onCleaned: (res: CleanActionResult, detail: string) => Promise<void>;
}

export const DiskAnalyzerPage: React.FC<DiskAnalyzerPageProps> = ({
  drives,
  places = [],
  settings,
  initialSubTab,
  initialScanPath,
  onConsumeScanPath,
  onCleaned
}) => {
  const [subTab, setSubTab] = useState<AnalyzerTab>('treemap');
  const [scanSummary, setScanSummary] = useState<ScanSummary | null>(null);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<ScanProgressPayload | null>(null);
  const [folderView, setFolderView] = useState<FolderView | null>(null);
  const [currentFolderId, setCurrentFolderId] = useState(0);
  const [selectedTile, setSelectedTile] = useState<TreemapTile | null>(null);
  const [highlightCat, setHighlightCat] = useState<FileCategory | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  // Roomy Developer Junk state
  const [devJunk, setDevJunk] = useState<DevJunkItem[]>([]);
  const [junkTicked, setJunkTicked] = useState<Set<number>>(new Set());
  const [loadingJunk, setLoadingJunk] = useState(false);

  // Roomy 3-Pass Duplicates state
  const [dupes, setDupes] = useState<DuplicateGroup[]>([]);
  const [dupesTicked, setDupesTicked] = useState<Set<number>>(new Set());
  const [dupeMinMb, setDupeMinMb] = useState(settings.duplicateMinSizeMb || 1);
  const [loadingDupes, setLoadingDupes] = useState(false);

  // Large & Stale Files
  const [largeFiles, setLargeFiles] = useState<LargeOrStaleFile[]>([]);
  const [largeMinMb, setLargeMinMb] = useState(50);
  const [largeMinAge, setLargeMinAge] = useState(0);
  const [loadingLarge, setLoadingLarge] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialSubTab === 'dupes' || initialSubTab === 'junk' || initialSubTab === 'large') {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  useEffect(() => {
    if (initialScanPath && !scanning) {
      startScan(initialScanPath);
      onConsumeScanPath?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialScanPath]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        window.byteClean.pickFolder().then((p) => {
          if (p) void startScan(p);
        });
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r' && scanSummary) {
        e.preventDefault();
        startScan(scanSummary.rootPath);
      } else if (e.key === 'Backspace' && folderView && folderView.breadcrumbs.length > 1 && (subTab === 'treemap' || subTab === 'list')) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          const parent = folderView.breadcrumbs[folderView.breadcrumbs.length - 2];
          if (parent) loadFolder(parent.id);
        }
      } else if ((e.ctrlKey || e.metaKey) && ['1', '2', '3', '4', '5'].includes(e.key) && scanSummary) {
        e.preventDefault();
        const map: Record<string, AnalyzerTab> = { '1': 'treemap', '2': 'list', '3': 'junk', '4': 'dupes', '5': 'large' };
        setSubTab(map[e.key]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanSummary, folderView, subTab]);

  useEffect(() => {
    return window.byteClean.onScanProgress((p) => setProgress(p));
  }, []);

  const startScan = async (targetPath: string) => {
    setScanning(true);
    setProgress(null);
    setStatusMsg(null);
    setSelectedTile(null);
    try {
      const sum = await window.byteClean.invokeEngine<ScanSummary>('scan', {
        path: targetPath,
        useCompressedSize: settings.useCompressedSize,
        excludePaths: settings.excludePaths
      });
      setScanSummary(sum);
      setCurrentFolderId(sum.rootId);
      await loadFolder(sum.rootId);
      setRefreshToken((v) => v + 1);
      // Preload dev junk badge just like Roomy
      loadDevJunk(sum.rootId);
    } catch (err) {
      if (!String(err).includes('cancelled')) {
        setStatusMsg(`Scan note: ${String(err)}`);
      }
    } finally {
      setScanning(false);
    }
  };

  const loadFolder = async (nodeId: number) => {
    const view = await window.byteClean.invokeEngine<FolderView>('list_dir', { nodeId });
    setFolderView(view);
    setCurrentFolderId(nodeId);
    setSelectedTile(null);
  };

  const loadDevJunk = async (nodeId = 0) => {
    setLoadingJunk(true);
    try {
      const items = await window.byteClean.invokeEngine<DevJunkItem[]>('dev_junk', { nodeId });
      setDevJunk(items);
      setJunkTicked(new Set(items.map((i) => i.id)));
    } finally {
      setLoadingJunk(false);
    }
  };

  const loadDuplicates = async (minMb = dupeMinMb) => {
    if (!scanSummary) return;
    setLoadingDupes(true);
    try {
      const groups = await window.byteClean.invokeEngine<DuplicateGroup[]>('duplicates', {
        nodeId: 0,
        minSize: Math.max(1024, minMb * 1024 * 1024)
      });
      setDupes(groups);
      // Tick every copy EXCEPT the first (shortest path) so 1 copy is always kept
      const ticked = new Set<number>();
      for (const g of groups) {
        for (let i = 1; i < g.copies.length; i++) ticked.add(g.copies[i].id);
      }
      setDupesTicked(ticked);
    } finally {
      setLoadingDupes(false);
    }
  };

  const loadLargeFiles = async (minMb = largeMinMb, ageDays = largeMinAge) => {
    if (!scanSummary) return;
    setLoadingLarge(true);
    try {
      const list = await window.byteClean.invokeEngine<LargeOrStaleFile[]>('large_files', {
        nodeId: 0,
        minSize: minMb * 1024 * 1024,
        minAgeDays: ageDays
      });
      setLargeFiles(list);
    } finally {
      setLoadingLarge(false);
    }
  };

  useEffect(() => {
    if (!scanSummary) return;
    if (subTab === 'dupes') loadDuplicates();
    if (subTab === 'large') loadLargeFiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab]);

  const trashNodeIds = async (nodeIds: number[], label: string) => {
    if (nodeIds.length === 0) return;
    const res = await window.byteClean.invokeEngine<CleanActionResult>('trash_nodes', {
      nodeIds,
      useRecycleBin: settings.useRecycleBin
    });
    await onCleaned(res, label);
    setStatusMsg(
      `${label}: reclaimed ${formatBytes(res.freedBytes)} (${res.removedCount} items ${
        res.usedRecycleBin ? 'moved to Recycle Bin' : 'deleted'
      }).`
    );
    await loadFolder(currentFolderId);
    setRefreshToken((v) => v + 1);
    if (subTab === 'junk') await loadDevJunk(0);
    if (subTab === 'dupes') await loadDuplicates();
    if (subTab === 'large') await loadLargeFiles();
  };

  const junkKinds = useMemo(() => {
    const map = new Map<string, { size: number; ids: number[] }>();
    for (const j of devJunk) {
      const cur = map.get(j.kind) ?? { size: 0, ids: [] };
      cur.size += j.size;
      cur.ids.push(j.id);
      map.set(j.kind, cur);
    }
    return Array.from(map.entries());
  }, [devJunk]);

  const totalJunkBytes = useMemo(() => devJunk.reduce((s, j) => s + j.size, 0), [devJunk]);
  const selectedJunkBytes = useMemo(
    () => devJunk.filter((j) => junkTicked.has(j.id)).reduce((s, j) => s + j.size, 0),
    [devJunk, junkTicked]
  );

  const selectedDupesBytes = useMemo(() => {
    let sum = 0;
    for (const g of dupes) {
      for (const c of g.copies) {
        if (dupesTicked.has(c.id)) sum += g.size;
      }
    }
    return sum;
  }, [dupes, dupesTicked]);

  const handleTrashDupes = async () => {
    // Safety guard: never allow deleting every copy in any group
    const safeSet = new Set(dupesTicked);
    for (const g of dupes) {
      if (g.copies.every((c) => safeSet.has(c.id))) {
        safeSet.delete(g.copies[0].id);
      }
    }
    await trashNodeIds(Array.from(safeSet), `Duplicate Cleanup (${safeSet.size} files)`);
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Disk analyzer</h1>
          <p className="page-subtitle">
            Multi-core disk scanner with interactive squarified treemap, developer junk detector, and 3-pass duplicate finder.
          </p>
        </div>
        <div className="header-actions">
          <button
            className="btn-primary"
            disabled={scanning}
            onClick={async () => {
              const picked = await window.byteClean.pickFolder();
              if (picked) startScan(picked);
            }}
          >
            <FolderOpen size={15} />
            <span>Scan folder…</span>
          </button>
          {scanSummary && (
            <button
              className="btn-secondary"
              disabled={scanning}
              onClick={() => startScan(scanSummary.rootPath)}
            >
              <RefreshCw size={15} />
              <span>Rescan</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Drive / Folder Launchers */}
      <div className="card" style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)' }}>Quick scan:</span>
          {drives.map((d) => (
            <button
              key={d.name}
              className="btn-secondary"
              disabled={scanning}
              onClick={() => startScan(`${d.name}\\`)}
            >
              <HardDrive size={14} />
              <span>{d.label} ({d.name}) · {formatBytes(d.usedBytes, 0)}</span>
            </button>
          ))}
          {places.slice(0, 3).map((pl) => (
            <button
              key={pl.id}
              className="btn-secondary"
              disabled={scanning}
              onClick={() => startScan(pl.path)}
            >
              <Home size={14} />
              <span>{pl.name}</span>
            </button>
          ))}
          {places.length === 0 && (
            <button
              className="btn-secondary"
              disabled={scanning}
              onClick={() => startScan('C:\\Users')}
            >
              <Home size={14} />
              <span>Users Folder</span>
            </button>
          )}
        </div>
        {scanSummary && (
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            Scanned <strong>{formatCount(scanSummary.totalFiles)}</strong> files (
            <strong>{formatBytes(scanSummary.totalBytes)}</strong>) in{' '}
            <strong>{scanSummary.seconds}s</strong>
          </div>
        )}
      </div>

      {statusMsg && (
        <div className="card card-banner-info" style={{ padding: '10px 16px', fontSize: 13, fontWeight: 600 }}>
          {statusMsg}
        </div>
      )}

      {/* Live Scanning Progress */}
      {scanning && (
        <div className="card" style={{ padding: '28px', textAlign: 'center' }}>
          <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>
            Scanning across {navigator.hardwareConcurrency || 8} CPU cores…
          </div>
          <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--indigo)', marginBottom: 4 }}>
            {formatBytes(progress?.bytes ?? 0)} · {formatCount(progress?.files ?? 0)} files
          </div>
          <div className="mono" style={{ color: 'var(--text-secondary)', fontSize: 12, marginBottom: 14 }}>
            {progress?.current || 'Starting…'} ({progress?.seconds ?? 0}s)
          </div>
          <button
            className="btn-danger"
            onClick={() => window.byteClean.invokeEngine('cancel_scan')}
          >
            <XCircle size={15} />
            <span>Cancel scan</span>
          </button>
        </div>
      )}

      {/* Empty prompt before first scan */}
      {!scanning && !scanSummary && (
        <div className="card" style={{ padding: '48px 24px', textAlign: 'center' }}>
          <FolderTree size={40} color="var(--indigo)" style={{ marginBottom: 10 }} />
          <h3 style={{ margin: '0 0 6px' }}>Pick a drive or folder to visualize</h3>
          <p style={{ margin: '0 auto 18px', maxWidth: 480, color: 'var(--text-secondary)', fontSize: 13.5 }}>
            Byte-Clean scans folders in parallel, renders a Roomy-style squarified treemap, finds developer junk (`node_modules`, `target`, `.venv`, `bin/obj`), and detects byte-exact duplicates.
          </p>
          <button
            className="btn-primary"
            onClick={async () => {
              const picked = await window.byteClean.pickFolder();
              if (picked) startScan(picked);
            }}
          >
            <FolderOpen size={15} />
            <span>Choose folder to scan</span>
          </button>
        </div>
      )}

      {/* Active Scan Results */}
      {!scanning && scanSummary && folderView && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div className="tab-pills">
              <button className={`tab-pill ${subTab === 'treemap' ? 'active' : ''}`} onClick={() => setSubTab('treemap')}>
                <LayoutGrid size={14} />
                <span>Treemap</span>
              </button>
              <button className={`tab-pill ${subTab === 'list' ? 'active' : ''}`} onClick={() => setSubTab('list')}>
                <List size={14} />
                <span>List view</span>
              </button>
              <button className={`tab-pill ${subTab === 'junk' ? 'active' : ''}`} onClick={() => setSubTab('junk')}>
                <Code2 size={14} />
                <span>Developer junk</span>
                {totalJunkBytes > 0 && <span className="nav-badge">{formatBytes(totalJunkBytes)}</span>}
              </button>
              <button className={`tab-pill ${subTab === 'dupes' ? 'active' : ''}`} onClick={() => setSubTab('dupes')}>
                <Copy size={14} />
                <span>Duplicates</span>
              </button>
              <button className={`tab-pill ${subTab === 'large' ? 'active' : ''}`} onClick={() => setSubTab('large')}>
                <FileSearch size={14} />
                <span>Large &amp; stale files</span>
              </button>
            </div>

            {(subTab === 'treemap' || subTab === 'list') && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <button
                  className="btn-secondary"
                  disabled={folderView.breadcrumbs.length <= 1}
                  onClick={() => {
                    const parent = folderView.breadcrumbs[folderView.breadcrumbs.length - 2];
                    if (parent) loadFolder(parent.id);
                  }}
                >
                  <ArrowUp size={14} />
                  <span>Up</span>
                </button>
                <button
                  className="btn-secondary"
                  disabled={folderView.id === 0}
                  onClick={() => loadFolder(0)}
                >
                  <ArrowLeft size={14} />
                  <span>Root</span>
                </button>
              </div>
            )}
          </div>

          {/* Breadcrumb + File Type Chips */}
          {(subTab === 'treemap' || subTab === 'list') && (
            <div className="card" style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4, fontSize: 13 }}>
                  {folderView.breadcrumbs.map((b, i) => (
                    <React.Fragment key={b.id}>
                      {i > 0 && <span style={{ color: '#94a3b8' }}>/</span>}
                      <button
                        className="link-btn"
                        style={{ color: i === folderView.breadcrumbs.length - 1 ? 'var(--text-primary)' : 'var(--indigo)', fontWeight: 600 }}
                        onClick={() => loadFolder(b.id)}
                      >
                        {b.name}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
                <div style={{ fontSize: 13, fontWeight: 700 }}>
                  {formatBytes(folderView.size)} · {formatCount(folderView.fileCount)} files
                </div>
              </div>

              {subTab === 'treemap' && (
                <div className="chip-row">
                  <button
                    className={`chip-btn ${highlightCat === null ? 'active' : ''}`}
                    onClick={() => setHighlightCat(null)}
                  >
                    All types
                  </button>
                  {folderView.categories.map((c) => (
                    <button
                      key={c.category}
                      className={`chip-btn ${highlightCat === c.category ? 'active' : ''}`}
                      onClick={() => setHighlightCat((prev) => (prev === c.category ? null : c.category))}
                    >
                      <span
                        className="legend-swatch"
                        style={{ background: CATEGORY_COLORS[c.category] }}
                      />
                      <span>{c.category}</span>
                      <span>{formatBytes(c.size)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {subTab === 'treemap' && (
            <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <TreemapCanvas
                folderId={currentFolderId}
                refreshToken={refreshToken}
                highlightCategory={highlightCat}
                selectedId={selectedTile?.id ?? null}
                palette={settings.treemapPalette}
                isDark={isDarkTheme(
                  resolveThemeMode(
                    settings.theme,
                    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
                  )
                )}
                onSelect={setSelectedTile}
                onOpenFolder={(t) => loadFolder(t.id)}
              />

              {selectedTile ? (
                <div className="card-subtle" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, padding: '8px 10px' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {selectedTile.name} · {formatBytes(selectedTile.size)}
                    </div>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                      {selectedTile.path}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {selectedTile.hasChildren && (
                      <button className="btn-secondary" onClick={() => loadFolder(selectedTile.id)}>
                        Open folder
                      </button>
                    )}
                    <button
                      className="btn-secondary"
                      onClick={() => window.byteClean.invokeEngine('reveal_path', { path: selectedTile.path })}
                    >
                      <FolderOpen size={14} />
                      <span>Reveal</span>
                    </button>
                    <button
                      className="btn-secondary"
                      onClick={() => window.byteClean.copyText(selectedTile.path)}
                    >
                      <Copy size={14} />
                      <span>Copy path</span>
                    </button>
                    <button
                      className="btn-danger"
                      onClick={() => trashNodeIds([selectedTile.id], `Removed ${selectedTile.name}`)}
                    >
                      <Trash2 size={14} />
                      <span>Recycle</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  Click any block to inspect or recycle it; double-click a folder block to drill down.
                </div>
              )}
            </div>
          )}

          {subTab === 'list' && (
            <div className="card" style={{ padding: '10px 16px' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Type</th>
                    <th>Files</th>
                    <th>Share</th>
                    <th style={{ textAlign: 'right' }}>Size</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {folderView.children.slice(0, 200).map((c) => {
                    const pct = folderView.size > 0 ? (c.size / folderView.size) * 100 : 0;
                    return (
                      <tr key={c.id}>
                        <td>
                          <button
                            className="link-btn"
                            style={{ color: 'var(--text-primary)', fontWeight: c.kind === 'Dir' ? 700 : 500 }}
                            onClick={() => (c.kind === 'Dir' && c.hasChildren ? loadFolder(c.id) : undefined)}
                          >
                            {c.name}{c.kind === 'Dir' ? '\\' : ''}
                          </button>
                        </td>
                        <td>
                          <span className="pill-tag info">{c.category}</span>
                        </td>
                        <td>{formatCount(c.fileCount)}</td>
                        <td style={{ width: 140 }}>
                          <div style={{ height: 7, background: 'var(--bg-subtle)', borderRadius: 99, overflow: 'hidden' }}>
                            <div
                              style={{
                                height: '100%',
                                width: `${Math.max(2, pct)}%`,
                                background: CATEGORY_COLORS[c.category]
                              }}
                            />
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatBytes(c.size)}</td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              className="btn-secondary"
                              style={{ padding: '4px 8px' }}
                              title="Reveal in Explorer"
                              onClick={() => window.byteClean.invokeEngine('reveal_path', { path: c.path })}
                            >
                              <FolderOpen size={13} />
                            </button>
                            <button
                              className="btn-secondary"
                              style={{ padding: '4px 8px', color: '#dc2626' }}
                              title="Move to Recycle Bin"
                              onClick={() => trashNodeIds([c.id], `Removed ${c.name}`)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {subTab === 'junk' && (
            <>
              <div className="card" style={{ padding: '14px 18px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <div>
                    <h3 className="card-title">Developer junk ({devJunk.length} folders)</h3>
                    <p className="card-subtitle">
                      Build artifacts &amp; caches (`node_modules`, `target`, `bin/obj`, `.venv`, `.gradle`, etc.) protected by Roomy-grade install guards.
                    </p>
                  </div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--indigo)' }}>
                    {formatBytes(totalJunkBytes)}
                  </div>
                </div>

                <div className="chip-row" style={{ marginBottom: 14 }}>
                  {junkKinds.map(([kind, info]) => {
                    const allOn = info.ids.every((id) => junkTicked.has(id));
                    return (
                      <button
                        key={kind}
                        className={`chip-btn ${allOn ? 'active' : ''}`}
                        onClick={() => {
                          setJunkTicked((prev) => {
                            const next = new Set(prev);
                            for (const id of info.ids) {
                              if (allOn) next.delete(id);
                              else next.add(id);
                            }
                            return next;
                          });
                        }}
                      >
                        <span>{kind}</span>
                        <span>{formatBytes(info.size)}</span>
                      </button>
                    );
                  })}
                </div>

                {loadingJunk ? (
                  <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>Scanning developer artifacts…</div>
                ) : devJunk.length === 0 ? (
                  <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-secondary)' }}>
                    No developer junk detected inside {scanSummary.rootPath}.
                  </div>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th style={{ width: 38 }}></th>
                        <th>Kind &amp; Project</th>
                        <th>Path</th>
                        <th style={{ textAlign: 'right' }}>Size</th>
                      </tr>
                    </thead>
                    <tbody>
                      {devJunk.map((item) => (
                        <tr key={item.id} title={item.description}>
                          <td>
                            <input
                              type="checkbox"
                              checked={junkTicked.has(item.id)}
                              onChange={(e) => {
                                setJunkTicked((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(item.id);
                                  else next.delete(item.id);
                                  return next;
                                });
                              }}
                            />
                          </td>
                          <td>
                            <span className="pill-tag info" style={{ marginRight: 8 }}>{item.kind}</span>
                            <strong>{item.projectName}</strong>
                          </td>
                          <td className="mono" style={{ color: 'var(--text-secondary)', fontSize: 11.5 }}>{item.path}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatBytes(item.size)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="sticky-bar">
                <div>
                  <strong>{formatBytes(selectedJunkBytes)}</strong> selected in{' '}
                  <strong>{junkTicked.size}</strong> folders
                </div>
                <button
                  className="btn-danger"
                  disabled={junkTicked.size === 0}
                  onClick={() => trashNodeIds(Array.from(junkTicked), `Developer Junk (${junkTicked.size} folders)`)}
                >
                  <Trash2 size={15} />
                  <span>Move to Recycle Bin</span>
                </button>
              </div>
            </>
          )}

          {subTab === 'dupes' && (
            <>
              <div className="card" style={{ padding: '14px 18px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                  <div>
                    <h3 className="card-title">3-Pass Duplicate Finder</h3>
                    <p className="card-subtitle">
                      Matches exact bytes (Size → 64 KB prefix → Full SHA-256). Keeps the cleanest/shortest path automatically.
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <label style={{ fontSize: 12.5, fontWeight: 600 }}>Min size:</label>
                    <select
                      className="select-input"
                      value={dupeMinMb}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setDupeMinMb(val);
                        loadDuplicates(val);
                      }}
                    >
                      <option value={0.1}>100 KB</option>
                      <option value={1}>1 MB</option>
                      <option value={10}>10 MB</option>
                      <option value={50}>50 MB</option>
                    </select>
                  </div>
                </div>

                {loadingDupes ? (
                  <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-secondary)' }}>
                    Comparing candidate files with 3-pass SHA-256…
                  </div>
                ) : dupes.length === 0 ? (
                  <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-secondary)' }}>
                    No duplicate files found above {dupeMinMb} MB.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {dupes.slice(0, 80).map((g) => (
                      <div key={g.hash} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '10px 14px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 13 }}>
                          <strong>
                            {g.copies.length} copies of {formatBytes(g.size)}
                          </strong>
                          <span className="pill-tag moderate">{formatBytes(g.wasted)} wasted</span>
                        </div>
                        {g.copies.map((c, idx) => (
                          <div
                            key={c.id}
                            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '5px 0' }}
                          >
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', flex: 1 }}>
                              <input
                                type="checkbox"
                                checked={dupesTicked.has(c.id)}
                                onChange={(e) => {
                                  setDupesTicked((prev) => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(c.id);
                                    else next.delete(c.id);
                                    return next;
                                  });
                                }}
                              />
                              <span className="mono" style={{ fontSize: 12 }}>{c.path}</span>
                              {idx === 0 && <span className="pill-tag safe">Original / Keep</span>}
                            </label>
                            <button
                              className="btn-secondary"
                              style={{ padding: '3px 8px' }}
                              onClick={() => window.byteClean.invokeEngine('reveal_path', { path: c.path })}
                            >
                              <FolderOpen size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="sticky-bar">
                <div>
                  <strong>{formatBytes(selectedDupesBytes)}</strong> selected in{' '}
                  <strong>{dupesTicked.size}</strong> duplicate copies
                </div>
                <button
                  className="btn-danger"
                  disabled={dupesTicked.size === 0}
                  onClick={handleTrashDupes}
                >
                  <Trash2 size={15} />
                  <span>Move duplicates to Recycle Bin</span>
                </button>
              </div>
            </>
          )}

          {subTab === 'large' && (
            <div className="card" style={{ padding: '14px 18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                <div>
                  <h3 className="card-title">Large &amp; stale files</h3>
                  <p className="card-subtitle">Pinpoint massive archives, ISOs, videos, or untouched files taking disk space.</p>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    className="select-input"
                    value={largeMinMb}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setLargeMinMb(v);
                      loadLargeFiles(v, largeMinAge);
                    }}
                  >
                    <option value={25}>&gt;= 25 MB</option>
                    <option value={50}>&gt;= 50 MB</option>
                    <option value={100}>&gt;= 100 MB</option>
                    <option value={500}>&gt;= 500 MB</option>
                    <option value={1024}>&gt;= 1 GB</option>
                  </select>
                  <select
                    className="select-input"
                    value={largeMinAge}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setLargeMinAge(v);
                      loadLargeFiles(largeMinMb, v);
                    }}
                  >
                    <option value={0}>Any age</option>
                    <option value={30}>Untouched 30+ days</option>
                    <option value={90}>Untouched 90+ days</option>
                    <option value={365}>Untouched 1+ year</option>
                  </select>
                </div>
              </div>

              {loadingLarge ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>Filtering scanned tree…</div>
              ) : largeFiles.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>No files match these criteria.</div>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>File</th>
                      <th>Category</th>
                      <th>Age</th>
                      <th style={{ textAlign: 'right' }}>Size</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {largeFiles.map((f) => (
                      <tr key={f.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{f.name}</div>
                          <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{f.path}</div>
                        </td>
                        <td><span className="pill-tag info">{f.category}</span></td>
                        <td>{f.ageDays}d ago</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatBytes(f.size)}</td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              className="btn-secondary"
                              style={{ padding: '4px 8px' }}
                              onClick={() => window.byteClean.invokeEngine('reveal_path', { path: f.path })}
                            >
                              <FolderOpen size={13} />
                            </button>
                            <button
                              className="btn-secondary"
                              style={{ padding: '4px 8px', color: '#dc2626' }}
                              onClick={() => trashNodeIds([f.id], `Removed large file ${f.name}`)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
};
