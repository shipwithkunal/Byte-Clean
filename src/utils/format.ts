export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  if (idx === 0) return `${Math.round(val)} B`;
  const fixed = val >= 100 ? val.toFixed(0) : val.toFixed(decimals);
  return `${fixed.replace(/\.0$/, '')} ${units[idx]}`;
}

export function formatCount(n: number): string {
  return new Intl.NumberFormat('en-US').format(Math.max(0, Math.round(n)));
}

export function formatTimeAgo(iso: string | null): string {
  if (!iso) return 'Not scanned yet';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Recently';
  const diffSec = Math.floor((Date.now() - dt.getTime()) / 1000);
  if (diffSec < 45) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  return `today at ${dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

export function shortOsName(caption: string, build: string): string {
  if (/windows 11/i.test(caption)) return 'Windows 11';
  if (/windows 10/i.test(caption)) return 'Windows 10';
  const b = Number(build);
  if (!Number.isNaN(b) && b >= 22000) return 'Windows 11';
  return caption || 'Windows';
}
