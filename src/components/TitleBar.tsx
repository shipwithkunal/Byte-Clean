import React, { useState } from 'react';
import { Minus, Square, Copy, X, Sun, Moon, Palette, Search } from 'lucide-react';
import { ByteCleanLogo } from './Logo';
import { ThemeMode } from '../types/api';

interface TitleBarProps {
  theme: ThemeMode;
  onCycleTheme: () => void;
  onOpenAppearance: () => void;
  onOpenCommandPalette: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  theme,
  onCycleTheme,
  onOpenAppearance,
  onOpenCommandPalette
}) => {
  const [maximized, setMaximized] = useState(false);

  const handleMaximize = async () => {
    const next = await window.byteClean.toggleMaximize();
    setMaximized(next);
  };

  const isDark = theme === 'dark' || theme === 'midnight' || theme === 'obsidian';

  return (
    <header className="titlebar">
      <div className="titlebar-brand">
        <ByteCleanLogo size={20} framed={false} />
        <span>Byte-Clean</span>
      </div>
      <div className="titlebar-controls">
        <button
          className="titlebar-btn"
          style={{ width: 'auto', padding: '0 10px', gap: 6, display: 'inline-flex', fontSize: 11.5, fontWeight: 600 }}
          title="Quick jump & actions (Ctrl+K)"
          onClick={onOpenCommandPalette}
        >
          <Search size={12} />
          <span>Quick jump · Ctrl+K</span>
        </button>
        <button
          className="titlebar-btn"
          title={`Switch theme (current: ${theme})`}
          onClick={onCycleTheme}
        >
          {isDark ? <Sun size={14} /> : <Moon size={14} />}
        </button>
        <button
          className="titlebar-btn"
          title="Customize themes & appearance"
          onClick={onOpenAppearance}
        >
          <Palette size={14} />
        </button>
        <button
          className="titlebar-btn"
          title="Minimize"
          onClick={() => window.byteClean.minimize()}
        >
          <Minus size={14} />
        </button>
        <button
          className="titlebar-btn"
          title={maximized ? 'Restore' : 'Maximize'}
          onClick={handleMaximize}
        >
          {maximized ? <Copy size={12} /> : <Square size={12} />}
        </button>
        <button
          className="titlebar-btn close"
          title="Close"
          onClick={() => window.byteClean.close()}
        >
          <X size={14} />
        </button>
      </div>
    </header>
  );
};
