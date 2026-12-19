export type FileCategory =
  | 'Folder'
  | 'Video'
  | 'Image'
  | 'Audio'
  | 'Archive'
  | 'Document'
  | 'Code'
  | 'App'
  | 'Other';

export type NavTab =
  | 'overview'
  | 'boost'
  | 'smart'
  | 'analyzer'
  | 'startup'
  | 'privacy'
  | 'uninstaller'
  | 'it-tools'
  | 'activity'
  | 'settings';

export interface CategoryTotal {
  category: FileCategory;
  size: number;
  files: number;
}

export interface ScanSummary {
  rootPath: string;
  rootId: number;
  totalBytes: number;
  totalFiles: number;
  errors: number;
  guarded: number;
  seconds: number;
  categories: CategoryTotal[];
}

export interface NodeChild {
  id: number;
  name: string;
  path: string;
  kind: 'Dir' | 'File' | 'Symlink' | 'Other';
  category: FileCategory;
  size: number;
  fileCount: number;
  unreadable: boolean;
  hasChildren: boolean;
  lastModifiedUnixMs: number;
}

export interface Breadcrumb {
  id: number;
  name: string;
  path: string;
}

export interface FolderView {
  id: number;
  name: string;
  path: string;
  size: number;
  fileCount: number;
  breadcrumbs: Breadcrumb[];
  children: NodeChild[];
  categories: CategoryTotal[];
}

export interface TreemapTile {
  id: number;
  name: string;
  path: string;
  category: FileCategory;
  size: number;
  fileCount: number;
  hasChildren: boolean;
  depth: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DevJunkItem {
  id: number;
  kind: string;
  projectName: string;
  description: string;
  path: string;
  size: number;
}

export interface DuplicateCopy {
  id: number;
  path: string;
  lastModifiedUnixMs: number;
}

export interface DuplicateGroup {
  size: number;
  wasted: number;
  hash: string;
  copies: DuplicateCopy[];
}

export interface SmartCategoryItem {
  id: string;
  categoryId: string;
  name: string;
  path: string;
  size: number;
  fileCount: number;
  safety: 'Safe' | 'Moderate';
  description: string;
  selectedByDefault: boolean;
  requiresAdmin?: boolean;
}

export interface SmartCategorySummary {
  id: string;
  name: string;
  subtitle: string;
  iconKey: string;
  size: number;
  fileCount: number;
  safety: 'Safe' | 'Moderate';
  description: string;
  items: SmartCategoryItem[];
}

export interface SmartScanResult {
  totalReclaimableBytes: number;
  totalItems: number;
  healthScore: number;
  healthLabel: string;
  scannedAtIso: string;
  seconds: number;
  categories: SmartCategorySummary[];
}

export interface DriveOverview {
  name: string;
  label: string;
  format: string;
  driveType: string;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  appsBytes: number;
  SystemBytes?: number;
  systemBytes: number;
  personalBytes: number;
  otherBytes: number;
  isSystemDrive: boolean;
}

export interface UserPlace {
  id: string;
  name: string;
  path: string;
}

export interface BloatProcess {
  pid: number;
  name: string;
  displayName: string;
  category: string;
  memoryBytes: number;
  description: string;
  recommendedToStop: boolean;
}

export interface PcBoostStatus {
  cpuUsagePercent: number;
  totalRamBytes: number;
  availableRamBytes: number;
  usedRamBytes: number;
  ramLoadPercent: number;
  powerPlanName: string;
  powerPlanGuid: string;
  isAdmin: boolean;
  stoppableProcesses: BloatProcess[];
}

export interface PcBoostResult {
  ramFreedBytes: number;
  tempClearedBytes: number;
  processesStopped: number;
  processesFailed: number;
  beforeRamPercent: number;
  afterRamPercent: number;
  dnsFlushed: boolean;
  powerPlanApplied: string;
  steps: string[];
}

export interface DiskSpeedResult {
  drive: string;
  seqWriteMBps: number;
  seqReadMBps: number;
  seconds: number;
  testSizeMb: number;
}

export interface DiagnosticCommandResult {
  toolId: string;
  title: string;
  exitCode: number;
  requiresAdmin: boolean;
  status: string;
  seconds: number;
  output: string;
}

export interface TroubleshootHealth {
  isAdmin: boolean;
  windowsUpdateRunning: boolean;
  bitsRunning: boolean;
  cryptSvcRunning: boolean;
  internetReachable: boolean;
  latencyMs: number;
  brokenPathEntries: string[];
  recommendations: string[];
}

export interface OverviewData {
  smart: SmartScanResult;
  drives: DriveOverview[];
  places?: UserPlace[];
  boost?: PcBoostStatus;
  startupHighImpact: number;
  startupTotal: number;
  hostname: string;
  osCaption: string;
  osBuild: string;
  isAdmin: boolean;
}

export interface StartupEntry {
  id: string;
  name: string;
  publisher: string;
  command: string;
  location: string;
  scope: string;
  impact: 'High' | 'Medium' | 'Low';
  enabled: boolean;
  registryKey: string;
  registryValueName: string;
}

export interface PrivacyItem {
  id: string;
  appName: string;
  dataType: string;
  path: string;
  size: number;
  fileCount: number;
  browserRunning: boolean;
  riskNote: string;
  selectedByDefault: boolean;
}

export interface InstalledApp {
  id: string;
  name: string;
  publisher: string;
  version: string;
  estimatedSizeBytes: number;
  installDate: string;
  installLocation: string;
  uninstallString: string;
  quietUninstallString: string;
  registryPath: string;
  isSystemComponent: boolean;
}

export interface PhysicalDisk {
  deviceId: string;
  model: string;
  mediaType: string;
  interfaceType: string;
  serialNumber: string;
  sizeBytes: number;
  healthStatus: string;
  operationalStatus: string;
  firmwareVersion: string;
  temperatureCelsius: number | null;
  wearLevelPercent: number | null;
}

export interface SystemFootprint {
  totalRamBytes: number;
  availableRamBytes: number;
  pagefileBytes: number;
  hibernationFileBytes: number;
  hibernationEnabled: boolean;
  windowsUpdateCacheBytes: number;
  winSxSBytes: number;
  recycleBinBytes: number;
  recycleBinItems: number;
  vssShadowStorageUsedBytes: number;
  vssShadowStorageMaxBytes: number;
  hostname: string;
  osCaption: string;
  osBuild: string;
  isAdmin: boolean;
}

export interface ProcessMemory {
  pid: number;
  name: string;
  workingSetBytes: number;
  privateBytes: number;
  executablePath: string | null;
}

export interface LargeOrStaleFile {
  id: number;
  name: string;
  path: string;
  category: FileCategory;
  size: number;
  lastModifiedUnixMs: number;
  ageDays: number;
}

export interface EmptyDirOrShortcut {
  kind: 'EmptyFolder' | 'BrokenShortcut';
  path: string;
  targetPath: string;
  reason: string;
}

export interface CleanActionResult {
  freedBytes: number;
  removedCount: number;
  failedCount: number;
  usedRecycleBin: boolean;
  errors: string[];
  skippedInUseCount?: number;
  accessDeniedCount?: number;
  needsAdminIds?: string[];
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  action: string;
  detail: string;
  freedBytes: number;
  itemsCount: number;
  status: 'Success' | 'Partial' | 'Info';
}

export type ThemeMode = 'light' | 'dark' | 'midnight' | 'obsidian' | 'system';
export type AccentPreset = 'indigo' | 'navy' | 'emerald' | 'violet' | 'cyan' | 'amber';
export type DensityMode = 'comfortable' | 'compact';
export type TreemapPalette = 'vibrant' | 'pastel' | 'brand';

export interface AppSettings {
  useRecycleBin: boolean;
  useCompressedSize: boolean;
  duplicateMinSizeMb: number;
  excludePaths: string[];
  scheduleEnabled: boolean;
  scheduleDay: string;
  scheduleTime: string;
  autoSmartScanOnLaunch: boolean;
  shredPasses: number;
  theme: ThemeMode;
  accent: AccentPreset;
  density: DensityMode;
  reducedMotion: boolean;
  treemapPalette: TreemapPalette;
}

export interface ScanProgressPayload {
  event: 'scan_progress';
  files: number;
  bytes: number;
  current: string;
  seconds: number;
}

declare global {
  interface Window {
    byteClean: {
      invokeEngine: <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>;
      onScanProgress: (callback: (payload: ScanProgressPayload) => void) => () => void;
      pickFolder: () => Promise<string | null>;
      pickFiles: () => Promise<string[]>;
      minimize: () => Promise<void>;
      toggleMaximize: () => Promise<boolean>;
      close: () => Promise<void>;
      isMaximized: () => Promise<boolean>;
      getSettings: () => Promise<AppSettings>;
      saveSettings: (settings: AppSettings) => Promise<boolean>;
      getActivityLog: () => Promise<ActivityLogEntry[]>;
      appendActivityLog: (entry: Omit<ActivityLogEntry, 'id' | 'timestamp'>) => Promise<ActivityLogEntry[]>;
      clearActivityLog: () => Promise<boolean>;
      exportAuditReport: (reportData: Record<string, unknown>) => Promise<{ saved: boolean; path?: string }>;
      launchItCommand: (commandId: string) => Promise<{ launched: boolean; message: string }>;
      relaunchAsAdmin: () => Promise<boolean>;
      cleanAsAdmin: (itemIds: string[], useRecycleBin: boolean) => Promise<CleanActionResult>;
      copyText: (text: string) => Promise<boolean>;
    };
  }
}
