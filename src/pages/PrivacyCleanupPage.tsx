import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw, Shield, ShieldCheck, Trash2 } from 'lucide-react';
import { CleanActionResult, PrivacyItem } from '../types/api';
import { formatBytes } from '../utils/format';

interface PrivacyCleanupPageProps {
  onCleaned: (res: CleanActionResult, detail: string) => Promise<void>;
}

export const PrivacyCleanupPage: React.FC<PrivacyCleanupPageProps> = ({ onCleaned }) => {
  const [items, setItems] = useState<PrivacyItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [cleaning, setCleaning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await window.byteClean.invokeEngine<PrivacyItem[]>('privacy_scan');
      setItems(res);
      setSelected(new Set(res.filter((i) => i.selectedByDefault && !i.browserRunning).map((i) => i.id)));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const selectedBytes = useMemo(
    () => items.filter((i) => selected.has(i.id)).reduce((s, i) => s + i.size, 0),
    [items, selected]
  );

  const handleClean = async () => {
    setCleaning(true);
    setMessage(null);
    try {
      const ids = Array.from(selected);
      const res = await window.byteClean.invokeEngine<CleanActionResult>('privacy_clean', { ids });
      await onCleaned(res, `Privacy Cleanup (${ids.length} trace groups)`);
      if (res.errors.length > 0) {
        setMessage(`Cleaned ${formatBytes(res.freedBytes)}. Note: ${res.errors[0]}`);
      } else {
        setMessage(`Privacy traces cleared (${formatBytes(res.freedBytes)} reclaimed).`);
      }
      await load();
    } finally {
      setCleaning(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Privacy cleanup</h1>
          <p className="page-subtitle">
            Inspect and wipe browser histories, cookies, autofill forms, Windows Recent lists, Run MRU, and DNS cache.
          </p>
        </div>
        <div className="header-actions">
          <button className="btn-secondary" onClick={load} disabled={loading}>
            <RefreshCw size={15} />
            <span>Rescan traces</span>
          </button>
        </div>
      </div>

      {message && (
        <div className="card card-banner-success" style={{ padding: '12px 16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
            <ShieldCheck size={16} />
            <span>{message}</span>
          </div>
        </div>
      )}

      <div className="card" style={{ padding: '14px 18px' }}>
        {loading ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-secondary)' }}>Inspecting browser profiles &amp; Windows MRU…</div>
        ) : items.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-secondary)' }}>
            <Shield size={32} style={{ marginBottom: 8, opacity: 0.6 }} />
            <div>No browser or Windows privacy traces detected.</div>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 38 }}></th>
                <th>Application &amp; Trace</th>
                <th>Note</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Size</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={selected.has(item.id)}
                      disabled={item.browserRunning}
                      onChange={(e) => {
                        setSelected((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(item.id);
                          else next.delete(item.id);
                          return next;
                        });
                      }}
                    />
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>
                      {item.appName} — {item.dataType}
                    </div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{item.path}</div>
                  </td>
                  <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{item.riskNote}</td>
                  <td>
                    {item.browserRunning ? (
                      <span className="pill-tag moderate">
                        <AlertTriangle size={12} />
                        Close browser
                      </span>
                    ) : (
                      <span className="pill-tag safe">Ready</span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>
                    {item.size > 0 ? formatBytes(item.size) : `${item.fileCount} item`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="sticky-bar">
        <div>
          <strong>{formatBytes(selectedBytes)}</strong> selected across{' '}
          <strong>{selected.size}</strong> privacy categories
        </div>
        <button
          className="btn-primary"
          disabled={selected.size === 0 || cleaning}
          onClick={handleClean}
        >
          <Trash2 size={15} />
          <span>{cleaning ? 'Cleaning…' : 'Clear selected traces'}</span>
        </button>
      </div>
    </>
  );
};
