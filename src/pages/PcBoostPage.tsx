import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Gauge,
  MemoryStick,
  Power,
  RefreshCw,
  Rocket,
  Zap
} from 'lucide-react';
import { PcBoostResult, PcBoostStatus } from '../types/api';
import { formatBytes } from '../utils/format';

interface PcBoostPageProps {
  initialStatus?: PcBoostStatus | null;
  onBoostComplete: (res: PcBoostResult) => Promise<void>;
}

export const PcBoostPage: React.FC<PcBoostPageProps> = ({ initialStatus, onBoostComplete }) => {
  const [status, setStatus] = useState<PcBoostStatus | null>(initialStatus ?? null);
  const [loading, setLoading] = useState(!initialStatus);
  const [boosting, setBoosting] = useState(false);
  const [selectedPids, setSelectedPids] = useState<Set<number>>(new Set());
  const [trimRam, setTrimRam] = useState(true);
  const [cleanTemp, setCleanTemp] = useState(true);
  const [flushDns, setFlushDns] = useState(true);
  const [targetPlan, setTargetPlan] = useState<string>('');
  const [lastResult, setLastResult] = useState<PcBoostResult | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const s = await window.byteClean.invokeEngine<PcBoostStatus>('boost_status');
      setStatus(s);
      setSelectedPids(
        new Set(s.stoppableProcesses.filter((p) => p.recommendedToStop).map((p) => p.pid))
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const selectedRam = useMemo(() => {
    if (!status) return 0;
    return status.stoppableProcesses
      .filter((p) => selectedPids.has(p.pid))
      .reduce((sum, p) => sum + p.memoryBytes, 0);
  }, [status, selectedPids]);

  const runOneClickBoost = async () => {
    setBoosting(true);
    try {
      const res = await window.byteClean.invokeEngine<PcBoostResult>('boost_run', {
        pidsToStop: Array.from(selectedPids),
        trimRam,
        cleanTemp,
        flushDns,
        powerPlan: targetPlan || null
      });
      setLastResult(res);
      await onBoostComplete(res);
      await load();
    } finally {
      setBoosting(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">1-Click PC Boost</h1>
          <p className="page-subtitle">
            Reclaim bloated working-set RAM, stop unnecessary background apps, clear temp junk, and tune Windows power plan.
          </p>
        </div>
        <div className="header-actions">
          <button className="btn-secondary" onClick={load} disabled={loading || boosting}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
            <span>Refresh telemetry</span>
          </button>
          <button className="btn-primary" onClick={runOneClickBoost} disabled={boosting}>
            <Rocket size={15} />
            <span>{boosting ? 'Boosting PC…' : 'Boost PC Now'}</span>
          </button>
        </div>
      </div>

      {/* Live Telemetry Hero */}
      <section className="hero-banner">
        <div className="hero-left">
          <div className="hero-tag">
            <Zap size={12} />
            <span>REAL-TIME PERFORMANCE TURBO</span>
          </div>
          <h2 className="hero-title">
            {status ? `${status.ramLoadPercent}% RAM · ${status.cpuUsagePercent}% CPU` : 'Sampling system…'}
          </h2>
          <p className="hero-desc">
            {status
              ? `${formatBytes(status.availableRamBytes)} free of ${formatBytes(status.totalRamBytes)} · Power plan: ${status.powerPlanName} · ${status.stoppableProcesses.length} background apps detected`
              : 'Analyzing active background processes and working-set memory.'}
          </p>
          <div className="hero-actions">
            <button className="btn-hero" disabled={boosting} onClick={runOneClickBoost}>
              <Rocket size={16} />
              <span>{boosting ? 'Optimizing RAM & CPU…' : '1-Click Boost PC'}</span>
            </button>
            <span className="hero-meta">
              <MemoryStick size={14} />
              <span>Est. process RAM selected: {formatBytes(selectedRam)}</span>
            </span>
          </div>
        </div>

        <div className="grid-2" style={{ gridTemplateColumns: '1fr 1fr', gap: 12, minWidth: 260, zIndex: 1 }}>
          <div style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.18)', borderRadius: 14, padding: '14px 16px', textAlign: 'center' }}>
            <Cpu size={20} style={{ opacity: 0.9, marginBottom: 4 }} />
            <div style={{ fontSize: 26, fontWeight: 700 }}>{status?.cpuUsagePercent ?? 0}%</div>
            <div style={{ fontSize: 11, opacity: 0.78 }}>CPU Load</div>
          </div>
          <div style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.18)', borderRadius: 14, padding: '14px 16px', textAlign: 'center' }}>
            <Gauge size={20} style={{ opacity: 0.9, marginBottom: 4 }} />
            <div style={{ fontSize: 26, fontWeight: 700 }}>{status?.ramLoadPercent ?? 0}%</div>
            <div style={{ fontSize: 11, opacity: 0.78 }}>RAM Used</div>
          </div>
        </div>
      </section>

      {lastResult && (
        <section className="card card-banner-success">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 15 }}>
              <CheckCircle2 size={18} />
              <span>
                Boost complete! RAM: {lastResult.beforeRamPercent}% → {lastResult.afterRamPercent}% ·{' '}
                {formatBytes(lastResult.ramFreedBytes)} RAM freed · {formatBytes(lastResult.tempClearedBytes)} temp cleared ·{' '}
                {lastResult.processesStopped} processes stopped
              </span>
            </div>
          </div>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 12.5, lineHeight: 1.6 }}>
            {lastResult.steps.map((s, idx) => (
              <li key={idx}>{s}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Boost Options */}
      <div className="grid-4">
        <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <strong style={{ fontSize: 13.5 }}>Trim Working-Set RAM</strong>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Win32 `EmptyWorkingSet` sweep</div>
          </div>
          <button className={`toggle ${trimRam ? 'on' : ''}`} onClick={() => setTrimRam((v) => !v)} />
        </div>
        <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <strong style={{ fontSize: 13.5 }}>Clear Volatile Temp</strong>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Fast parallel `%TEMP%` clean</div>
          </div>
          <button className={`toggle ${cleanTemp ? 'on' : ''}`} onClick={() => setCleanTemp((v) => !v)} />
        </div>
        <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <strong style={{ fontSize: 13.5 }}>Flush DNS Cache</strong>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Reset stale resolver lookups</div>
          </div>
          <button className={`toggle ${flushDns ? 'on' : ''}`} onClick={() => setFlushDns((v) => !v)} />
        </div>
        <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Power size={15} color="var(--indigo)" />
            <strong style={{ fontSize: 13 }}>Power Plan</strong>
          </div>
          <select
            className="select-input"
            value={targetPlan}
            onChange={(e) => setTargetPlan(e.target.value)}
          >
            <option value="">Keep current</option>
            <option value="high">High Performance</option>
            <option value="balanced">Balanced</option>
            <option value="powersaver">Power Saver</option>
          </select>
        </div>
      </div>

      {/* Unnecessary Background Processes Table */}
      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Unnecessary background processes ({status?.stoppableProcesses.length ?? 0})</h3>
            <p className="card-subtitle">
              Critical Windows OS services, Explorer, Security, and Byte-Clean itself are strictly protected and never listed.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="btn-secondary"
              onClick={() =>
                setSelectedPids(new Set((status?.stoppableProcesses ?? []).map((p) => p.pid)))
              }
            >
              Select all
            </button>
            <button className="btn-secondary" onClick={() => setSelectedPids(new Set())}>
              Clear selection
            </button>
          </div>
        </div>

        {loading ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-secondary)' }}>
            Inspecting running processes and memory footprint…
          </div>
        ) : !status || status.stoppableProcesses.length === 0 ? (
          <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-secondary)' }}>
            <Activity size={30} style={{ opacity: 0.6, marginBottom: 6 }} />
            <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>System is already lean</div>
            <div style={{ fontSize: 13 }}>No unnecessary background bloat apps detected right now. You can still run RAM Trim &amp; Temp Clean above.</div>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 38 }}></th>
                <th>Process</th>
                <th>Category</th>
                <th>Note</th>
                <th style={{ textAlign: 'right' }}>RAM Used</th>
              </tr>
            </thead>
            <tbody>
              {status.stoppableProcesses.map((p) => (
                <tr key={p.pid}>
                  <td>
                    <input
                      type="checkbox"
                      checked={selectedPids.has(p.pid)}
                      onChange={(e) => {
                        setSelectedPids((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(p.pid);
                          else next.delete(p.pid);
                          return next;
                        });
                      }}
                    />
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>
                      {p.displayName}{' '}
                      {p.recommendedToStop && <span className="pill-tag moderate" style={{ marginLeft: 6 }}>Recommended</span>}
                    </div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      {p.name}.exe · PID {p.pid}
                    </div>
                  </td>
                  <td><span className="pill-tag info">{p.category}</span></td>
                  <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{p.description}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatBytes(p.memoryBytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
};
