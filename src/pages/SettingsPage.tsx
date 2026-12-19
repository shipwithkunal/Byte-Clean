import React, { useEffect, useState } from 'react';
import { FolderPlus, Palette, RotateCcw, Save, Trash2 } from 'lucide-react';
import { AppSettings, DensityMode, TreemapPalette } from '../types/api';
import { ByteCleanLogo } from '../components/Logo';
import { ACCENT_OPTIONS, THEME_OPTIONS } from '../utils/theme';

interface SettingsPageProps {
  settings: AppSettings;
  onLivePreview: (next: AppSettings) => void;
  onSave: (next: AppSettings) => Promise<void>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ settings, onLivePreview, onSave }) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const updateDraft = (patch: Partial<AppSettings>, applyImmediately = false) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (applyImmediately) {
      onLivePreview(next);
      void onSave(next);
    }
  };

  const commit = async () => {
    onLivePreview(draft);
    await onSave(draft);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2500);
  };

  const resetAppearance = async () => {
    const next: AppSettings = {
      ...draft,
      theme: 'light',
      accent: 'indigo',
      density: 'comfortable',
      reducedMotion: false,
      treemapPalette: 'vibrant'
    };
    setDraft(next);
    onLivePreview(next);
    await onSave(next);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2500);
  };

  const addExclusion = async () => {
    const picked = await window.byteClean.pickFolder();
    if (picked && !draft.excludePaths.includes(picked)) {
      setDraft((prev) => ({ ...prev, excludePaths: [...prev.excludePaths, picked] }));
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings &amp; customization</h1>
          <p className="page-subtitle">
            Personalize dark mode, color themes, UI density, treemap palette, scan exclusions, and schedules.
          </p>
        </div>
        <div className="header-actions">
          <button className="btn-secondary" onClick={resetAppearance}>
            <RotateCcw size={14} />
            <span>Reset appearance</span>
          </button>
          <button className="btn-primary" onClick={commit}>
            <Save size={15} />
            <span>Save settings</span>
          </button>
        </div>
      </div>

      {savedBanner && (
        <div className="card card-banner-success" style={{ padding: '10px 16px', fontSize: 13, fontWeight: 600 }}>
          Settings &amp; theme saved locally.
        </div>
      )}

      {/* Appearance & Themes Studio */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Palette size={17} color="var(--indigo)" />
              <span>Theme &amp; visual customization</span>
            </h3>
            <p className="card-subtitle">Changes apply immediately across all panels and persist automatically.</p>
          </div>
        </div>

        <div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8 }}>
            WORKSPACE THEME
          </div>
          <div className="theme-grid">
            {THEME_OPTIONS.map((t) => (
              <button
                key={t.id}
                className={`theme-card ${draft.theme === t.id ? 'active' : ''}`}
                onClick={() => updateDraft({ theme: t.id }, true)}
              >
                <div className="theme-preview" style={{ background: t.previewBg }}>
                  <div style={{ width: '58%', height: 6, borderRadius: 4, background: t.previewCard, opacity: 0.92 }} />
                  <div style={{ display: 'flex', gap: 4 }}>
                    <div style={{ width: '35%', height: 10, borderRadius: 4, background: t.previewCard }} />
                    <div style={{ width: '50%', height: 10, borderRadius: 4, background: t.previewCard, opacity: 0.65 }} />
                  </div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{t.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>{t.description}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8 }}>
            ACCENT &amp; HERO BANNER COLOR
          </div>
          <div className="accent-grid">
            {ACCENT_OPTIONS.map((a) => (
              <button
                key={a.id}
                className={`accent-chip ${draft.accent === a.id ? 'active' : ''}`}
                onClick={() => updateDraft({ accent: a.id }, true)}
              >
                <span className="accent-dot" style={{ background: a.primary }} />
                <span>{a.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid-3">
          <div className="card-subtle" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div>
              <strong style={{ fontSize: 13 }}>Layout density</strong>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>Compact fits more rows per screen</div>
            </div>
            <select
              className="select-input"
              value={draft.density}
              onChange={(e) => updateDraft({ density: e.target.value as DensityMode }, true)}
            >
              <option value="comfortable">Comfortable</option>
              <option value="compact">Compact (IT Pro)</option>
            </select>
          </div>

          <div className="card-subtle" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div>
              <strong style={{ fontSize: 13 }}>Treemap palette</strong>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>Disk analyzer tile color scheme</div>
            </div>
            <select
              className="select-input"
              value={draft.treemapPalette}
              onChange={(e) => updateDraft({ treemapPalette: e.target.value as TreemapPalette }, true)}
            >
              <option value="vibrant">Vibrant Roomy</option>
              <option value="pastel">Soft Pastel</option>
              <option value="brand">Brand Navy &amp; Steel</option>
            </select>
          </div>

          <div className="card-subtle" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div>
              <strong style={{ fontSize: 13 }}>Reduce animations</strong>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>Instant transitions for RDP/low-power</div>
            </div>
            <button
              className={`toggle ${draft.reducedMotion ? 'on' : ''}`}
              onClick={() => updateDraft({ reducedMotion: !draft.reducedMotion }, true)}
              aria-label="Toggle reduced animations"
            />
          </div>
        </div>
      </section>

      <div className="grid-2">
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h3 className="card-title">Cleanup &amp; scanner behavior</h3>

          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13.5 }}>
            <div>
              <strong>Use Windows Recycle Bin by default</strong>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Allows recovery if you clean something needed</div>
            </div>
            <button
              className={`toggle ${draft.useRecycleBin ? 'on' : ''}`}
              onClick={() => setDraft((p) => ({ ...p, useRecycleBin: !p.useRecycleBin }))}
            />
          </label>

          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13.5 }}>
            <div>
              <strong>Measure real NTFS compressed disk size</strong>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Uses Win32 `GetCompressedFileSizeW` on compressed/sparse files</div>
            </div>
            <button
              className={`toggle ${draft.useCompressedSize ? 'on' : ''}`}
              onClick={() => setDraft((p) => ({ ...p, useCompressedSize: !p.useCompressedSize }))}
            />
          </label>

          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13.5 }}>
            <div>
              <strong>Run smart scan on startup</strong>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Refresh health score &amp; reclaimable total automatically</div>
            </div>
            <button
              className={`toggle ${draft.autoSmartScanOnLaunch ? 'on' : ''}`}
              onClick={() => setDraft((p) => ({ ...p, autoSmartScanOnLaunch: !p.autoSmartScanOnLaunch }))}
            />
          </label>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13.5 }}>
            <div>
              <strong>Duplicate minimum file size</strong>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Skip tiny files during duplicate comparison</div>
            </div>
            <select
              className="select-input"
              value={draft.duplicateMinSizeMb}
              onChange={(e) => setDraft((p) => ({ ...p, duplicateMinSizeMb: Number(e.target.value) }))}
            >
              <option value={0.5}>500 KB</option>
              <option value={1}>1 MB</option>
              <option value={5}>5 MB</option>
              <option value={25}>25 MB</option>
            </select>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13.5 }}>
            <div>
              <strong>Secure shredder overwrite passes</strong>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Higher passes take longer on large files</div>
            </div>
            <select
              className="select-input"
              value={draft.shredPasses}
              onChange={(e) => setDraft((p) => ({ ...p, shredPasses: Number(e.target.value) }))}
            >
              <option value={1}>1 Pass (Fast zero/random)</option>
              <option value={2}>2 Passes (Recommended)</option>
              <option value={3}>3 Passes (DoD / NIST thorough)</option>
            </select>
          </div>
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h3 className="card-title">Scheduled scan &amp; exclusions</h3>

          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13.5 }}>
            <span><strong>Enable scheduled scan reminder</strong></span>
            <button
              className={`toggle ${draft.scheduleEnabled ? 'on' : ''}`}
              onClick={() => setDraft((p) => ({ ...p, scheduleEnabled: !p.scheduleEnabled }))}
            />
          </label>

          <div style={{ display: 'flex', gap: 10 }}>
            <select
              className="select-input"
              style={{ flex: 1 }}
              value={draft.scheduleDay}
              onChange={(e) => setDraft((p) => ({ ...p, scheduleDay: e.target.value }))}
            >
              {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <select
              className="select-input"
              style={{ flex: 1 }}
              value={draft.scheduleTime}
              onChange={(e) => setDraft((p) => ({ ...p, scheduleTime: e.target.value }))}
            >
              {['09:00 AM', '12:00 PM', '06:00 PM', '10:00 PM'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          <div style={{ marginTop: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: 13.5 }}>Excluded folders</strong>
              <button className="btn-secondary" style={{ padding: '5px 10px', fontSize: 12 }} onClick={addExclusion}>
                <FolderPlus size={14} />
                <span>Add folder</span>
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 150, overflowY: 'auto' }}>
              {draft.excludePaths.map((p) => (
                <div key={p} className="card-subtle" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px' }}>
                  <span className="mono" style={{ fontSize: 11.5 }}>{p}</span>
                  <button
                    className="btn-secondary"
                    style={{ padding: '3px 6px' }}
                    onClick={() => setDraft((prev) => ({ ...prev, excludePaths: prev.excludePaths.filter((x) => x !== p) }))}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Brand & Developer Card */}
      <section className="card card-banner-info" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <ByteCleanLogo size={54} framed />
          <div>
            <h3 style={{ margin: 0 }}>Byte-Clean · PC Cleaner &amp; IT Disk Suite</h3>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--brand-card-sub)' }}>
              Developed by <strong>Kunal Turkar</strong> · Brand palette: Deep Navy #182E46, Slate Blue #395871, Muted Steel #6D8CA0, Soft Mist #F2F7FA.
            </p>
          </div>
        </div>
        <span className="pill-tag info">v1.0.0</span>
      </section>
    </>
  );
};
