import React, { useEffect, useRef, useState } from 'react';
import { FileCategory, TreemapPalette, TreemapTile } from '../types/api';
import { formatBytes } from '../utils/format';

export const CATEGORY_COLORS: Record<FileCategory, string> = {
  Folder: '#7d8796',
  Video: '#e5566c',
  Image: '#f2a33a',
  Audio: '#9a6be0',
  Archive: '#b08d5f',
  Document: '#4c8ee8',
  Code: '#36b487',
  App: '#ec7a3c',
  Other: '#6f8fa6'
};

const PALETTES: Record<TreemapPalette, Record<FileCategory, string>> = {
  vibrant: CATEGORY_COLORS,
  pastel: {
    Folder: '#8e9aaf',
    Video: '#e87d8f',
    Image: '#f3b768',
    Audio: '#b18be8',
    Archive: '#c2a67d',
    Document: '#6ea4ed',
    Code: '#5cc79f',
    App: '#f09460',
    Other: '#8ba4b8'
  },
  brand: {
    Folder: '#395871',
    Video: '#182E46',
    Image: '#4B6E8C',
    Audio: '#5C7F9C',
    Archive: '#6D8CA0',
    Document: '#2A4966',
    Code: '#356E78',
    App: '#233B57',
    Other: '#829EB0'
  }
};

interface TreemapCanvasProps {
  folderId: number;
  refreshToken: number;
  highlightCategory: FileCategory | null;
  selectedId: number | null;
  palette?: TreemapPalette;
  isDark?: boolean;
  onSelect: (tile: TreemapTile | null) => void;
  onOpenFolder: (tile: TreemapTile) => void;
}

function mixHex(a: string, b: string, amount: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => {
    const ca = (pa >> shift) & 255;
    const cb = (pb >> shift) & 255;
    return Math.round(ca + (cb - ca) * amount);
  };
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}

export const TreemapCanvas: React.FC<TreemapCanvasProps> = ({
  folderId,
  refreshToken,
  highlightCategory,
  selectedId,
  palette = 'vibrant',
  isDark = false,
  onSelect,
  onOpenFolder
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const tilesRef = useRef<TreemapTile[]>([]);
  const hoveredRef = useRef<TreemapTile | null>(null);
  const [tooltip, setTooltip] = useState<{ tile: TreemapTile; x: number; y: number } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let timer = 0;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    update();
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(update, 100);
    });
    ro.observe(el);
    return () => {
      window.clearTimeout(timer);
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    if (size.width <= 0 || size.height <= 0) return;
    let cancelled = false;

    window.byteClean
      .invokeEngine<TreemapTile[]>('treemap', {
        nodeId: folderId,
        width: size.width,
        height: size.height
      })
      .then((tiles) => {
        if (cancelled) return;
        tilesRef.current = tiles;
        paintBase();
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderId, size.width, size.height, refreshToken]);

  useEffect(() => {
    paintBase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightCategory, selectedId, palette, isDark]);

  const paintBase = () => {
    const canvas = canvasRef.current;
    if (!canvas || size.width <= 0 || size.height <= 0) return;
    if (!baseRef.current) baseRef.current = document.createElement('canvas');
    const base = baseRef.current;

    const dpr = window.devicePixelRatio || 1;
    for (const c of [canvas, base]) {
      c.width = Math.round(size.width * dpr);
      c.height = Math.round(size.height * dpr);
    }
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;

    const ctx = base.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.textBaseline = 'top';

    const activeColors = PALETTES[palette] || CATEGORY_COLORS;

    for (const t of tilesRef.current) {
      if (t.hasChildren) {
        const lightness = isDark
          ? Math.min(34, 15 + t.depth * 3)
          : Math.max(66, 93 - t.depth * 3.5);
        ctx.fillStyle = `hsl(214 22% ${lightness}%)`;
        ctx.fillRect(t.x + 0.5, t.y + 0.5, t.w - 1, t.h - 1);
        if (t.w >= 64 && t.h >= 40) {
          ctx.fillStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(24, 46, 70, 0.06)';
          ctx.fillRect(t.x + 0.5, t.y + 0.5, t.w - 1, 16);
          ctx.save();
          ctx.beginPath();
          ctx.rect(t.x + 2, t.y, t.w - 6, t.h);
          ctx.clip();
          ctx.font = '600 11px Inter, Segoe UI, sans-serif';
          ctx.fillStyle = isDark ? '#dce6f4' : '#182E46';
          ctx.fillText(t.name, t.x + 5, t.y + 3);
          ctx.restore();
        }
      } else {
        const faded = highlightCategory !== null && highlightCategory !== t.category;
        if (faded) {
          ctx.fillStyle = isDark ? '#232c3d' : '#e2e8f0';
          ctx.fillRect(t.x + 0.5, t.y + 0.5, t.w - 1, t.h - 1);
          continue;
        }
        const col = activeColors[t.category] || activeColors.Other;
        const grad = ctx.createLinearGradient(t.x, t.y, t.x + t.w, t.y + t.h);
        grad.addColorStop(0, mixHex(col, '#ffffff', 0.22));
        grad.addColorStop(1, mixHex(col, '#000000', 0.16));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(t.x + 0.5, t.y + 0.5, Math.max(0, t.w - 1), Math.max(0, t.h - 1), Math.min(3, t.w / 4, t.h / 4));
        ctx.fill();

        if (t.w >= 50 && t.h >= 30) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(t.x + 3, t.y, t.w - 6, t.h);
          ctx.clip();
          ctx.font = '600 11px Inter, Segoe UI, sans-serif';
          ctx.fillStyle = 'rgba(255,255,255,0.96)';
          ctx.fillText(t.name, t.x + 6, t.y + 5);
          if (t.h >= 46) {
            ctx.font = '10.5px Inter, Segoe UI, sans-serif';
            ctx.fillStyle = 'rgba(255,255,255,0.85)';
            ctx.fillText(formatBytes(t.size), t.x + 6, t.y + 19);
          }
          ctx.restore();
        }
      }
    }

    drawOverlay();
  };

  const drawOverlay = () => {
    const canvas = canvasRef.current;
    const base = baseRef.current;
    if (!canvas || !base) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(base, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const hov = hoveredRef.current;
    if (hov) {
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(hov.x + 0.5, hov.y + 0.5, hov.w - 1, hov.h - 1);
    }

    if (selectedId !== null) {
      const sel = tilesRef.current.find((t) => t.id === selectedId);
      if (sel) {
        ctx.strokeStyle = isDark ? '#f8fafc' : '#182E46';
        ctx.lineWidth = 2;
        ctx.strokeRect(sel.x + 1.5, sel.y + 1.5, Math.max(0, sel.w - 3), Math.max(0, sel.h - 3));
      }
    }
  };

  const hitTest = (x: number, y: number): TreemapTile | null => {
    const tiles = tilesRef.current;
    for (let i = tiles.length - 1; i >= 0; i--) {
      const t = tiles[i];
      if (x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h) return t;
    }
    return null;
  };

  return (
    <div className="treemap-wrap" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        style={{ display: 'block', cursor: 'pointer' }}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const tile = hitTest(e.clientX - rect.left, e.clientY - rect.top);
          if (tile !== hoveredRef.current) {
            hoveredRef.current = tile;
            drawOverlay();
          }
          if (tile) {
            setTooltip({ tile, x: e.clientX + 14, y: e.clientY + 14 });
          } else {
            setTooltip(null);
          }
        }}
        onMouseLeave={() => {
          hoveredRef.current = null;
          setTooltip(null);
          drawOverlay();
        }}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const tile = hitTest(e.clientX - rect.left, e.clientY - rect.top);
          onSelect(tile);
        }}
        onDoubleClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const tile = hitTest(e.clientX - rect.left, e.clientY - rect.top);
          if (tile && tile.hasChildren) onOpenFolder(tile);
        }}
      />

      {tooltip && (
        <div
          className="treemap-tooltip"
          style={{
            left: Math.min(tooltip.x, window.innerWidth - 360),
            top: Math.min(tooltip.y, window.innerHeight - 90)
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: 2 }}>
            {tooltip.tile.name} · {formatBytes(tooltip.tile.size)}
          </div>
          <div style={{ opacity: 0.78, fontSize: 11 }}>{tooltip.tile.path}</div>
        </div>
      )}
    </div>
  );
};
