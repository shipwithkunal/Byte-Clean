import React from 'react';
import { History, Trash2 } from 'lucide-react';
import { ActivityLogEntry } from '../types/api';
import { formatBytes } from '../utils/format';

interface ActivityLogPageProps {
  entries: ActivityLogEntry[];
  onClear: () => Promise<void>;
}

export const ActivityLogPage: React.FC<ActivityLogPageProps> = ({ entries, onClear }) => {
  const totalFreed = entries.reduce((sum, e) => sum + (e.freedBytes || 0), 0);

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Activity log</h1>
          <p className="page-subtitle">
            Local audit trail of scans, cleanups, startup changes, and IT actions on this PC.
          </p>
        </div>
        <div className="header-actions">
          <div className="pill-status">
            <span>Total reclaimed: {formatBytes(totalFreed)}</span>
          </div>
          {entries.length > 0 && (
            <button className="btn-secondary" onClick={onClear}>
              <Trash2 size={14} />
              <span>Clear log</span>
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: '14px 18px' }}>
        {entries.length === 0 ? (
          <div style={{ padding: '44px 16px', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <History size={32} style={{ marginBottom: 8, opacity: 0.6 }} />
            <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>No recorded activity yet</div>
            <div style={{ fontSize: 13 }}>Cleanups, startup toggles, and IT exports will appear here automatically.</div>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Action</th>
                <th>Details</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Reclaimed</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: 'nowrap', color: 'var(--text-secondary)', fontSize: 12 }}>
                    {new Date(e.timestamp).toLocaleString()}
                  </td>
                  <td style={{ fontWeight: 600 }}>{e.action}</td>
                  <td>{e.detail}</td>
                  <td>
                    <span className={`pill-tag ${e.status === 'Success' ? 'safe' : e.status === 'Partial' ? 'moderate' : 'info'}`}>
                      {e.status}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>
                    {e.freedBytes > 0 ? formatBytes(e.freedBytes) : '—'}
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
