import React from 'react';
import {
  LayoutGrid,
  Rocket,
  Trash2,
  HardDrive,
  Zap,
  Shield,
  Package,
  Wrench,
  History,
  Settings,
  Monitor
} from 'lucide-react';
import { NavTab } from '../types/api';
import { ByteCleanLogo } from './Logo';
import { formatBytes } from '../utils/format';

interface SidebarProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  reclaimableBytes?: number;
  ramLoadPercent?: number;
  hostname?: string;
  osLabel?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelect,
  reclaimableBytes = 0,
  ramLoadPercent,
  hostname = 'WORKSTATION',
  osLabel = 'Windows 11'
}) => {
  const workspaceItems: Array<{ id: NavTab; label: string; icon: React.ReactNode; badge?: string }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutGrid size={17} /> },
    {
      id: 'boost',
      label: 'PC Boost',
      icon: <Rocket size={17} />,
      badge: typeof ramLoadPercent === 'number' && ramLoadPercent > 0 ? `${ramLoadPercent}% RAM` : undefined
    },
    {
      id: 'smart',
      label: 'Smart cleanup',
      icon: <Trash2 size={17} />,
      badge: reclaimableBytes > 0 ? formatBytes(reclaimableBytes) : undefined
    },
    { id: 'analyzer', label: 'Disk analyzer', icon: <HardDrive size={17} /> }
  ];

  const utilityItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'it-tools', label: 'Disk repair & IT', icon: <Wrench size={17} /> },
    { id: 'startup', label: 'Startup manager', icon: <Zap size={17} /> },
    { id: 'privacy', label: 'Privacy cleanup', icon: <Shield size={17} /> },
    { id: 'uninstaller', label: 'App uninstaller', icon: <Package size={17} /> },
    { id: 'activity', label: 'Activity log', icon: <History size={17} /> }
  ];

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <div className="brand-lockup">
          <ByteCleanLogo size={40} framed />
          <div className="brand-text">
            <span className="brand-name">Byte-Clean</span>
            <span className="brand-sub">PC CLEANER</span>
          </div>
        </div>

        <nav className="nav-section" aria-label="Workspace">
          <div className="nav-label">WORKSPACE</div>
          {workspaceItems.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => onSelect(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.badge && <span className="nav-badge">{item.badge}</span>}
            </button>
          ))}
        </nav>

        <nav className="nav-section" aria-label="System and Utilities">
          <div className="nav-label">REPAIR &amp; UTILITIES</div>
          {utilityItems.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => onSelect(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </div>

      <div className="sidebar-bottom">
        <button
          className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => onSelect('settings')}
        >
          <Settings size={17} />
          <span>Settings &amp; themes</span>
        </button>

        <div className="workstation-card">
          <div className="workstation-row">
            <div className="workstation-icon">
              <Monitor size={15} />
            </div>
            <div>
              <div className="workstation-host">{hostname}</div>
              <div className="workstation-os">{osLabel}</div>
            </div>
          </div>
          <div className="developer-credit">
            <span>Developed by</span>
            <strong>Kunal Turkar</strong>
          </div>
        </div>
      </div>
    </aside>
  );
};
