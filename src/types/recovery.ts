export type ImageKind = 'recovery' | 'boot' | 'vendor_boot' | 'init_boot' | 'unknown';

export type RecoveryVariant = 'twrp' | 'orangefox' | 'pbrp' | 'shrp';

export type PartitionScheme = 'ab_dynamic' | 'ab_legacy' | 'a_only_dynamic' | 'a_only_legacy';

export type CpuArch = 'arm64' | 'arm' | 'x86_64';

export interface ImageSegment {
  id: string;
  label: string;
  offset: number;
  size: number;
  alignedSize: number;
  colorClass: string;
  present: boolean;
}

export interface CpioEntry {
  name: string;
  mode: number;
  isDir: boolean;
  isSymlink: boolean;
  size: number;
  textContent?: string;
}

export interface FstabEntry {
  id: string;
  mountPoint: string;
  fsType: string;
  blockDevice: string;
  flags: string;
  display: string;
  backup: boolean;
  wipeable: boolean;
  slotSelect: boolean;
  logical: boolean;
}

export interface ParsedBootImage {
  fileName: string;
  fileSize: number;
  sha256: string;
  magic: 'ANDROID!' | 'VNDRBOOT' | 'UNKNOWN';
  imageKind: ImageKind;
  headerVersion: number;
  headerSize: number;
  pageSize: number;
  osVersion: string;
  securityPatch: string;
  boardName: string;
  cmdline: string;
  baseAddr: number;
  kernelAddr: number;
  kernelOffset: number;
  kernelSize: number;
  kernelCompression: string;
  kernelArch: CpuArch;
  ramdiskAddr: number;
  ramdiskOffset: number;
  ramdiskSize: number;
  ramdiskCompression: string;
  secondAddr: number;
  secondOffset: number;
  secondSize: number;
  tagsAddr: number;
  tagsOffset: number;
  dtbAddr: number;
  dtbOffset: number;
  dtbSize: number;
  recoveryDtboSize: number;
  recoveryDtboOffset: number;
  bootconfigSize: number;
  signatureSize: number;
  hasAvbFooter: boolean;
  avbOriginalImageSize?: number;
  hasSprdDhtbHeader: boolean;
  sprdHeaderOffset: number;
  dtbStrings: string[];
  segments: ImageSegment[];
  ramdiskEntries: CpioEntry[];
  extractedProps: Record<string, string>;
  detectedFstabRaw: string;
  parsedFstab: FstabEntry[];
  rawBuffers: {
    kernel?: Uint8Array;
    ramdisk?: Uint8Array;
    dtb?: Uint8Array;
    dtbo?: Uint8Array;
  };
  parseWarnings: string[];
}

export interface DeviceConfig {
  variant: RecoveryVariant;
  variantBranch: string;
  brand: string;
  codename: string;
  modelName: string;
  platform: string;
  isUnisocPlatform: boolean;
  arch: CpuArch;
  partitionScheme: PartitionScheme;
  recoveryAsBoot: boolean;
  usesVendorBoot: boolean;
  usesInitBoot: boolean;
  headerVersion: number;
  pageSize: number;
  baseAddr: string;
  kernelOffset: string;
  ramdiskOffset: string;
  secondOffset: string;
  tagsOffset: string;
  dtbOffset: string;
  cmdline: string;
  osVersion: string;
  securityPatch: string;
  screenResolution: string;
  twTheme: string;
  brightnessPath: string;
  includePrebuiltKernel: boolean;
  includePrebuiltDtb: boolean;
  supportCryptoFbe: boolean;
  useAdbSideload: boolean;
  enableMtp: boolean;
  useNtfs3g: boolean;
  disableVbmetaAvb: boolean;
  sprdSignVbmeta: boolean;
  maintainer: string;
  fstab: FstabEntry[];
}

export interface GeneratedFile {
  path: string;
  name: string;
  language: 'makefile' | 'shell' | 'fstab' | 'yaml' | 'markdown' | 'prop';
  category: 'device_tree' | 'github_ci' | 'scripts';
  content: string;
  description: string;
}

export interface GitHubPackConfig {
  githubUsername: string;
  repoName: string;
  branchName: string;
  manifestBranch: string;
  workflowMode: 'prebuilt_tree' | 'sprd_auto_dtgen';
  stockImageUrl: string;
  buildTarget: 'recoveryimage' | 'bootimage' | 'vendorbootimage';
  includePrebuiltBinaries: boolean;
  autoReleaseOnPush: boolean;
  uploadActionArtifact: boolean;
  runnerOs: 'ubuntu-22.04' | 'ubuntu-24.04';
  tgNotifyEnabled: boolean;
}
