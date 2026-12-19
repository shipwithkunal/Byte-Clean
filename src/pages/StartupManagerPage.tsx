import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, Zap } from 'lucide-react';
import { StartupEntry } from '../types/api';

interface StartupManagerPageProps {
  onLogged: (action: string, detail: string) => Promise<void>;
}

export const StartupManagerPage: React.FC<StartupManagerPageProps> = ({ onLogged }) => {
  const [entries, setEntries] = useState<StartupEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [impactFilter, setImpactFilter] = useState<'All' | 'High' | 'Medium' | 'Low'>('All');
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const list = await window.byteClean.invokeEngine<StartupEntry[]>('startup_list');
      setEntries(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      if (impactFilter !== 'All' && e.impact !== impactFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          e.name.toLowerCase().includes(q) ||
          e.publisher.toLowerCase().includes(q) ||
          e.command.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [entries, impactFilter, query]);

  const toggle = async (entry: StartupEntry) => {
    const next = !entry.enabled;
    setNotice(null);
    const res = await window.byteClean.invokeEngine<{ ok: boolean }>('startup_toggle', {
      entryId: entry.id,
      enabled: next
    });
    if (res.ok) {
      setEntries((prev) => prev.map((x) => (x.id === entry.id ? { ...x, enabled: next } : x)));
      await onLogged('Startup toggled', `${entry.name} -> ${next ? 'Enabled' : 'Disabled'}`);
    } else {
      setNotice(`Could not modify "${entry.name}". Machine-wide HKLM entries may require Administrator rights.`);
    }
  };

  const highCount = entries.filter((e) => e.enabled && e.impact === 'High').length;

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Startup manager</h1>
          <p className="page-subtitle">
            Control Windows Registry Run keys and Startup folder apps that affect boot and sign-in speed.
          </p>
        </div>
        <div className="header-actions">
          <div className="pill-status">
            <Zap size={14} color="#d97706" />
            <span>{highCount} high-impact active</span>
          </div>
          <button className="btn-secondary" onClick={load} disabled={loading}>
            <RefreshCw size={15} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="card card-banner-warn" style={{ padding: '10px 16px', fontSize: 13 }}>
          {notice}
        </div>
      )}

      <div className="card" style={{ padding: '14px 18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div style={{ position: 'relative', minWidth: 260 }}>
            <Search size={14} style={{ position: 'absolute', left: 11, top: 11, color: '#94a3b8' }} />
            <input
              className="input-text"
              style={{ paddingLeft: 32, width: '100%' }}
              placeholder="Filter startup apps…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="chip-row">
            {(['All', 'High', 'Medium', 'Low'] as const).map((lvl) => (
              <button
                key={lvl}
                className={`chip-btn ${impactFilter === lvl ? 'active' : ''}`}
                onClick={() => setImpactFilter(lvl)}
              >
                {lvl === 'All' ? 'All impacts' : `${lvl} impact`}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-secondary)' }}>Reading Windows StartupApproved &amp; Run keys…</div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-secondary)' }}>No startup entries match this filter.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Application</th>
                <th>Publisher</th>
                <th>Scope</th>
                <th>Impact</th>
                <th style={{ textAlign: 'right' }}>Enabled</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{e.name}</div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)', maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={e.command}>
                      {e.command}
                    </div>
                  </td>
                  <td>{e.publisher}</td>
                  <td><span className="pill-tag info">{e.scope}</span></td>
                  <td>
                    <span className={`pill-tag ${e.impact === 'High' ? 'high' : e.impact === 'Medium' ? 'moderate' : 'safe'}`}>
                      {e.impact}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      className={`toggle ${e.enabled ? 'on' : ''}`}
                      onClick={() => toggle(e)}
                      aria-label={`Toggle ${e.name}`}
                    />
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
