import { gunzipSync, gzipSync } from 'fflate';
import type {
  CpuArch,
  CpioEntry,
  DeviceConfig,
  FstabEntry,
  ImageKind,
  ImageSegment,
  ParsedBootImage,
  PartitionScheme,
} from '../types/recovery';

const textDecoder = new TextDecoder('utf-8', { fatal: false });
const textEncoder = new TextEncoder();

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  const slice = bytes.subarray(offset, Math.min(offset + length, bytes.length));
  let end = slice.indexOf(0);
  if (end === -1) end = slice.length;
  return textDecoder.decode(slice.subarray(0, end)).trim();
}

function readU32LE(view: DataView, offset: number): number {
  if (offset + 4 > view.byteLength) return 0;
  return view.getUint32(offset, true);
}

function readU64LE(view: DataView, offset: number): number {
  if (offset + 8 > view.byteLength) return 0;
  const lo = view.getUint32(offset, true);
  const hi = view.getUint32(offset + 4, true);
  return hi * 0x100000000 + lo;
}

function alignUp(value: number, pageSize: number): number {
  if (pageSize <= 0 || value <= 0) return 0;
  return Math.ceil(value / pageSize) * pageSize;
}

export function toHex(num: number, pad = 8): string {
  return '0x' + (num >>> 0).toString(16).padStart(pad, '0');
}

function decodeOsVersion(osVersionRaw: number): { osVersion: string; securityPatch: string } {
  if (!osVersionRaw) {
    return { osVersion: '14.0.0', securityPatch: '2025-10-05' };
  }
  const version = osVersionRaw >>> 11;
  const patch = osVersionRaw & 0x7ff;
  const a = (version >>> 14) & 0x7f;
  const b = (version >>> 7) & 0x7f;
  const c = version & 0x7f;
  const year = 2000 + (patch >>> 4);
  const month = patch & 0xf;
  const osVersion = `${a}.${b}.${c}`;
  const securityPatch =
    month >= 1 && month <= 12
      ? `${year}-${String(month).padStart(2, '0')}-05`
      : '2025-10-05';
  return { osVersion, securityPatch };
}

function encodeOsVersion(major: number, minor: number, patchVer: number, year: number, month: number): number {
  const version = ((major & 0x7f) << 14) | ((minor & 0x7f) << 7) | (patchVer & 0x7f);
  const patch = (((year - 2000) & 0x7f) << 4) | (month & 0xf);
  return ((version << 11) | patch) >>> 0;
}

async function computeSha256(bytes: Uint8Array): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const hashBuffer = await crypto.subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '0000000000000000000000000000000000000000000000000000000000000000';
}

function detectCompression(bytes: Uint8Array): string {
  if (bytes.length < 6) return 'empty';
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return 'gzip';
  if (bytes[0] === 0x02 && bytes[1] === 0x21 && bytes[2] === 0x4c && bytes[3] === 0x18) return 'lz4_legacy';
  if (bytes[0] === 0x04 && bytes[1] === 0x22 && bytes[2] === 0x4d && bytes[3] === 0x18) return 'lz4_frame';
  if (bytes[0] === 0xfd && bytes[1] === 0x37 && bytes[2] === 0x7a && bytes[3] === 0x58) return 'xz';
  if (bytes[0] === 0x28 && bytes[1] === 0xb5 && bytes[2] === 0x2f && bytes[3] === 0xfd) return 'zstd';
  if (
    bytes[0] === 0x30 &&
    bytes[1] === 0x37 &&
    bytes[2] === 0x30 &&
    bytes[3] === 0x37 &&
    bytes[4] === 0x30 &&
    (bytes[5] === 0x31 || bytes[5] === 0x32)
  ) {
    return 'raw_cpio';
  }
  return 'raw';
}

function detectKernelInfo(kernel: Uint8Array): { compression: string; arch: CpuArch } {
  if (kernel.length < 64) {
    return { compression: 'none', arch: 'arm64' };
  }
  // Check ARM64 Image magic "ARM\x64" at 0x38
  if (
    kernel[0x38] === 0x41 &&
    kernel[0x39] === 0x52 &&
    kernel[0x3a] === 0x4d &&
    kernel[0x3b] === 0x64
  ) {
    return { compression: 'Image (uncompressed)', arch: 'arm64' };
  }
  const comp = detectCompression(kernel);
  if (comp === 'gzip') {
    try {
      const decompressed = gunzipSync(kernel.subarray(0, Math.min(kernel.length, 4 * 1024 * 1024)));
      if (
        decompressed.length > 0x3c &&
        decompressed[0x38] === 0x41 &&
        decompressed[0x39] === 0x52 &&
        decompressed[0x3a] === 0x4d &&
        decompressed[0x3b] === 0x64
      ) {
        return { compression: 'Image.gz', arch: 'arm64' };
      }
      return { compression: 'gzip', arch: 'arm64' };
    } catch {
      return { compression: 'Image.gz (gzip)', arch: 'arm64' };
    }
  }
  if (comp === 'lz4_legacy' || comp === 'lz4_frame') {
    return { compression: 'Image.lz4', arch: 'arm64' };
  }
  // Check ARM32 zImage magic 0x016f2818 at 0x24
  if (
    kernel[0x24] === 0x18 &&
    kernel[0x25] === 0x28 &&
    kernel[0x26] === 0x6f &&
    kernel[0x27] === 0x01
  ) {
    return { compression: 'zImage', arch: 'arm' };
  }
  return { compression: comp === 'raw' ? 'Image (binary)' : comp, arch: 'arm64' };
}

function decompressLz4Block(src: Uint8Array, outMax = 32 * 1024 * 1024): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < src.length && out.length < outMax) {
    const token = src[i++];
    let litLen = token >>> 4;
    if (litLen === 15) {
      let lenByte = 255;
      while (lenByte === 255 && i < src.length) {
        lenByte = src[i++];
        litLen += lenByte;
      }
    }
    for (let j = 0; j < litLen && i < src.length; j++) {
      out.push(src[i++]);
    }
    if (i >= src.length) break;
    const offset = src[i] | (src[i + 1] << 8);
    i += 2;
    if (offset === 0) break;
    let matchLen = (token & 0x0f) + 4;
    if ((token & 0x0f) === 15) {
      let lenByte = 255;
      while (lenByte === 255 && i < src.length) {
        lenByte = src[i++];
        matchLen += lenByte;
      }
    }
    const start = out.length - offset;
    if (start < 0) break;
    for (let j = 0; j < matchLen; j++) {
      out.push(out[start + j]);
    }
  }
  return new Uint8Array(out);
}

function decompressLz4Legacy(bytes: Uint8Array): Uint8Array | null {
  try {
    const chunks: Uint8Array[] = [];
    let pos = 4;
    let total = 0;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    while (pos + 4 <= bytes.length) {
      const magicCheck = view.getUint32(pos, true);
      if (magicCheck === 0x184c2102) {
        pos += 4;
        continue;
      }
      const blockSize = magicCheck;
      pos += 4;
      if (blockSize === 0 || pos + blockSize > bytes.length) break;
      const decompressed = decompressLz4Block(bytes.subarray(pos, pos + blockSize));
      chunks.push(decompressed);
      total += decompressed.length;
      pos += blockSize;
      if (total > 64 * 1024 * 1024) break;
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }
    return merged.length > 0 ? merged : null;
  } catch {
    return null;
  }
}

function decompressRamdisk(ramdisk: Uint8Array, compression: string): Uint8Array | null {
  if (!ramdisk.length) return null;
  if (compression === 'raw_cpio') return ramdisk;
  if (compression === 'gzip') {
    try {
      return gunzipSync(ramdisk);
    } catch {
      return null;
    }
  }
  if (compression === 'lz4_legacy') {
    return decompressLz4Legacy(ramdisk);
  }
  return null;
}

function parseCpioNewc(data: Uint8Array): CpioEntry[] {
  const entries: CpioEntry[] = [];
  let offset = 0;
  const maxEntries = 2000;

  while (offset + 110 <= data.length && entries.length < maxEntries) {
    const magic = readAscii(data, offset, 6);
    if (magic !== '070701' && magic !== '070702') {
      break;
    }
    const modeHex = readAscii(data, offset + 14, 8);
    const filesizeHex = readAscii(data, offset + 54, 8);
    const namesizeHex = readAscii(data, offset + 94, 8);

    const mode = parseInt(modeHex, 16) || 0;
    const filesize = parseInt(filesizeHex, 16) || 0;
    const namesize = parseInt(namesizeHex, 16) || 0;

    const nameStart = offset + 110;
    if (nameStart + namesize > data.length) break;
    const name = readAscii(data, nameStart, namesize);
    const dataStart = alignUp(nameStart + namesize, 4);

    if (name === 'TRAILER!!!') {
      break;
    }

    const isDir = (mode & 0xf000) === 0x4000;
    const isSymlink = (mode & 0xf000) === 0xa000;

    let textContent: string | undefined;
    if (!isDir && filesize > 0 && filesize <= 512 * 1024 && dataStart + filesize <= data.length) {
      const lower = name.toLowerCase();
      if (
        lower.endsWith('.prop') ||
        lower.includes('fstab') ||
        lower.endsWith('.rc') ||
        lower.endsWith('.conf') ||
        lower.endsWith('.txt') ||
        lower.endsWith('.sh') ||
        lower.includes('build.prop') ||
        lower.includes('default.prop')
      ) {
        textContent = textDecoder.decode(data.subarray(dataStart, dataStart + filesize));
      }
    }

    entries.push({
      name: name.startsWith('/') ? name : `/${name}`,
      mode,
      isDir,
      isSymlink,
      size: filesize,
      textContent,
    });

    offset = alignUp(dataStart + filesize, 4);
  }
  return entries;
}

function parsePropsText(text: string): Record<string, string> {
  const props: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq > 0) {
      const key = line.slice(0, eq).trim();
      const val = line.slice(eq + 1).trim();
      if (key) props[key] = val;
    }
  }
  return props;
}

export function parseFstabText(text: string): FstabEntry[] {
  const rows: FstabEntry[] = [];
  let idx = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 3) continue;

    // Support both TWRP fstab (/mount fs /dev/block flags) and Android fstab (src mnt fs mnt_flags fs_mgr_flags)
    let mountPoint = '';
    let fsType = '';
    let blockDevice = '';
    let flags = '';

    if (parts[0].startsWith('/') && !parts[0].startsWith('/dev') && parts.length >= 3) {
      mountPoint = parts[0];
      fsType = parts[1];
      blockDevice = parts[2];
      flags = parts.slice(3).join(' ');
    } else if (parts.length >= 4) {
      blockDevice = parts[0];
      mountPoint = parts[1];
      fsType = parts[2];
      flags = parts.slice(3).join(' ');
    } else {
      continue;
    }

    const displayMatch = flags.match(/display="([^"]+)"/i);
    const display =
      displayMatch?.[1] ||
      mountPoint.replace(/^\//, '').replace(/^./, (c) => c.toUpperCase());

    rows.push({
      id: `fstab-${idx++}`,
      mountPoint,
      fsType,
      blockDevice,
      flags,
      display,
      backup: /backup=1/i.test(flags) || ['/boot', '/vendor_boot', '/dtbo', '/data'].includes(mountPoint),
      wipeable: /wipeingui/i.test(flags) || ['/data', '/cache', '/metadata'].includes(mountPoint),
      slotSelect: /slotselect/i.test(flags),
      logical: /logical/i.test(flags),
    });
  }
  return rows;
}

function scanDtbStrings(dtb: Uint8Array): string[] {
  if (dtb.length < 40) return [];
  // Look for FDT magic 0xd00dfeed
  let hasFdt = false;
  for (let i = 0; i <= Math.min(dtb.length - 4, 4096); i += 4) {
    if (dtb[i] === 0xd0 && dtb[i + 1] === 0x0d && dtb[i + 2] === 0xfe && dtb[i + 3] === 0xed) {
      hasFdt = true;
      break;
    }
  }
  if (!hasFdt) return [];
  const found = new Set<string>();
  const sample = textDecoder.decode(dtb.subarray(0, Math.min(dtb.length, 65536)));
  const matches = sample.match(/[a-zA-Z0-9][a-zA-Z0-9,._\-/\s]{4,48}/g) || [];
  for (const m of matches) {
    const clean = m.trim();
    if (
      clean.includes(',') ||
      clean.toLowerCase().includes('qualcomm') ||
      clean.toLowerCase().includes('mediatek') ||
      clean.toLowerCase().includes('xiaomi') ||
      clean.toLowerCase().includes('qcom') ||
      clean.toLowerCase().includes('mtp') ||
      clean.toLowerCase().includes('qrd')
    ) {
      found.add(clean);
      if (found.size >= 8) break;
    }
  }
  return Array.from(found);
}

export async function parseBootImage(rawBuffer: Uint8Array, fileName: string): Promise<ParsedBootImage> {
  const sha256 = await computeSha256(rawBuffer);
  const warnings: string[] = [];

  // Detect Spreadtrum / UNISOC DHTB secure boot signature header (512 bytes before ANDROID!/VNDRBOOT)
  let hasSprdDhtbHeader = false;
  let sprdHeaderOffset = 0;
  let buffer = rawBuffer;
  const topMagic = readAscii(rawBuffer, 0, 4);
  if (topMagic === 'DHTB' && rawBuffer.length > 520) {
    const innerMagic = readAscii(rawBuffer, 512, 8);
    if (innerMagic === 'ANDROID!' || innerMagic === 'VNDRBOOT') {
      hasSprdDhtbHeader = true;
      sprdHeaderOffset = 512;
      buffer = rawBuffer.subarray(512);
      warnings.push('检测到展锐 (UNISOC/SPRD) 512 字节 DHTB 签名头，已自动剥离并定位至真实镜像头 (+0x200)。');
    }
  }

  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const magicStr = readAscii(buffer, 0, 8);

  // Check AVB Footer ("AVBf" in last 64 bytes)
  let hasAvbFooter = false;
  let avbOriginalImageSize: number | undefined;
  if (rawBuffer.length >= 64) {
    const footerOffset = rawBuffer.length - 64;
    if (readAscii(rawBuffer, footerOffset, 4) === 'AVBf') {
      hasAvbFooter = true;
      const rawView = new DataView(rawBuffer.buffer, rawBuffer.byteOffset, rawBuffer.byteLength);
      avbOriginalImageSize = rawView.getUint32(footerOffset + 12, false);
    }
  }

  let magic: ParsedBootImage['magic'] = 'UNKNOWN';
  let imageKind: ImageKind = 'unknown';
  let headerVersion = 0;
  let headerSize = 0;
  let pageSize = 4096;
  let osVersion = '14.0.0';
  let securityPatch = '2025-10-05';
  let boardName = '';
  let cmdline = '';
  let baseAddr = 0x10000000;
  let kernelAddr = 0x10008000;
  let kernelSize = 0;
  let ramdiskAddr = 0x11000000;
  let ramdiskSize = 0;
  let secondAddr = 0x10f00000;
  let secondSize = 0;
  let tagsAddr = 0x10000100;
  let dtbAddr = 0x11f00000;
  let dtbSize = 0;
  let recoveryDtboSize = 0;
  let recoveryDtboOffset = 0;
  let bootconfigSize = 0;
  let signatureSize = 0;

  let kernelOffset = 0;
  let ramdiskOffset = 0;
  let secondOffset = 0;
  let tagsOffset = 0;
  let dtbOffset = 0;

  if (magicStr === 'ANDROID!') {
    magic = 'ANDROID!';
    headerVersion = readU32LE(view, 40);

    if (headerVersion >= 3) {
      // Boot Image Header v3 / v4
      pageSize = 4096;
      kernelSize = readU32LE(view, 8);
      ramdiskSize = readU32LE(view, 12);
      const osVerRaw = readU32LE(view, 16);
      const decoded = decodeOsVersion(osVerRaw);
      osVersion = decoded.osVersion;
      securityPatch = decoded.securityPatch;
      headerSize = readU32LE(view, 20) || (headerVersion === 4 ? 1584 : 1580);
      cmdline = readAscii(buffer, 44, 1536);
      if (headerVersion >= 4) {
        signatureSize = readU32LE(view, 1580);
      }

      kernelOffset = alignUp(headerSize, pageSize);
      ramdiskOffset = kernelOffset + alignUp(kernelSize, pageSize);

      if (kernelSize === 0 && ramdiskSize > 0) {
        imageKind = 'init_boot';
      } else if (fileName.toLowerCase().includes('recovery')) {
        imageKind = 'recovery';
      } else {
        imageKind = 'boot';
      }
    } else {
      // Boot Image Header v0 / v1 / v2
      kernelSize = readU32LE(view, 8);
      kernelAddr = readU32LE(view, 12);
      ramdiskSize = readU32LE(view, 16);
      ramdiskAddr = readU32LE(view, 20);
      secondSize = readU32LE(view, 24);
      secondAddr = readU32LE(view, 28);
      tagsAddr = readU32LE(view, 32);
      pageSize = readU32LE(view, 36) || 4096;
      const osVerRaw = readU32LE(view, 44);
      const decoded = decodeOsVersion(osVerRaw);
      osVersion = decoded.osVersion;
      securityPatch = decoded.securityPatch;
      boardName = readAscii(buffer, 48, 16);
      const cmd1 = readAscii(buffer, 64, 512);
      const cmd2 = readAscii(buffer, 608, 1024);
      cmdline = [cmd1, cmd2].filter(Boolean).join(' ').trim();

      baseAddr = (kernelAddr - 0x00008000) >>> 0;
      headerSize = pageSize;
      if (headerVersion >= 1) {
        recoveryDtboSize = readU32LE(view, 1632);
        recoveryDtboOffset = readU64LE(view, 1636);
        headerSize = readU32LE(view, 1644) || 1648;
      }
      if (headerVersion >= 2) {
        dtbSize = readU32LE(view, 1648);
        dtbAddr = readU64LE(view, 1652);
        headerSize = 1660;
      }

      kernelOffset = pageSize;
      ramdiskOffset = kernelOffset + alignUp(kernelSize, pageSize);
      secondOffset = ramdiskOffset + alignUp(ramdiskSize, pageSize);
      const afterSecond = secondOffset + alignUp(secondSize, pageSize);
      const afterDtbo =
        recoveryDtboSize > 0
          ? (recoveryDtboOffset > 0 ? recoveryDtboOffset : afterSecond) + alignUp(recoveryDtboSize, pageSize)
          : afterSecond;
      dtbOffset = dtbSize > 0 ? afterDtbo : 0;

      imageKind =
        fileName.toLowerCase().includes('boot') && !fileName.toLowerCase().includes('recovery')
          ? 'boot'
          : 'recovery';
    }
  } else if (magicStr === 'VNDRBOOT') {
    magic = 'VNDRBOOT';
    imageKind = 'vendor_boot';
    headerVersion = readU32LE(view, 8);
    pageSize = readU32LE(view, 12) || 4096;
    kernelAddr = readU32LE(view, 16);
    ramdiskAddr = readU32LE(view, 20);
    ramdiskSize = readU32LE(view, 24);
    cmdline = readAscii(buffer, 28, 2048);
    tagsAddr = readU32LE(view, 2076);
    boardName = readAscii(buffer, 2080, 16);
    // AOSP vendor_boot_img_hdr_v3/v4: header_size at 2096, dtb_size at 2100, dtb_addr (u64) at 2104
    headerSize = readU32LE(view, 2096) || (headerVersion >= 4 ? 2128 : 2112);
    dtbSize = readU32LE(view, 2100);
    dtbAddr = readU64LE(view, 2104);
    baseAddr = (kernelAddr - 0x00008000) >>> 0;
    if (headerVersion >= 4) {
      bootconfigSize = readU32LE(view, 2124);
    }
    const alignedHeader = alignUp(headerSize, pageSize);
    ramdiskOffset = alignedHeader;
    dtbOffset = ramdiskOffset + alignUp(ramdiskSize, pageSize);
  } else {
    warnings.push('未检测到标准 ANDROID! 或 VNDRBOOT 头部魔数，请确认是否为解包前原始分区镜像（非 sparse 稀疏镜像）。');
  }

  const kernelBuf =
    kernelSize > 0 && kernelOffset + kernelSize <= buffer.length
      ? buffer.subarray(kernelOffset, kernelOffset + kernelSize)
      : new Uint8Array(0);
  const ramdiskBuf =
    ramdiskSize > 0 && ramdiskOffset + ramdiskSize <= buffer.length
      ? buffer.subarray(ramdiskOffset, ramdiskOffset + ramdiskSize)
      : new Uint8Array(0);
  const dtbBuf =
    dtbSize > 0 && dtbOffset + dtbSize <= buffer.length
      ? buffer.subarray(dtbOffset, dtbOffset + dtbSize)
      : new Uint8Array(0);
  const dtboBuf =
    recoveryDtboSize > 0 && recoveryDtboOffset + recoveryDtboSize <= buffer.length
      ? buffer.subarray(recoveryDtboOffset, recoveryDtboOffset + recoveryDtboSize)
      : new Uint8Array(0);

  if (ramdiskSize > 0 && ramdiskBuf.length === 0) {
    warnings.push('Ramdisk 偏移超出文件总长度，镜像可能已被截断。');
  }

  const kernelInfo = detectKernelInfo(kernelBuf);
  const ramdiskCompression = detectCompression(ramdiskBuf);
  const decompressedRamdisk = decompressRamdisk(ramdiskBuf, ramdiskCompression);

  let ramdiskEntries: CpioEntry[] = [];
  if (decompressedRamdisk) {
    ramdiskEntries = parseCpioNewc(decompressedRamdisk);
  } else if (ramdiskBuf.length > 0 && ramdiskCompression !== 'empty') {
    warnings.push(
      `Ramdisk 采用 ${ramdiskCompression.toUpperCase()} 压缩格式，当前已完成头部与偏移解析；如需深度解包 CPIO 文件列表，建议使用 gzip/lz4_legacy 格式或导入已解包 ramdisk。`
    );
  }

  const extractedProps: Record<string, string> = {};
  let detectedFstabRaw = '';

  for (const entry of ramdiskEntries) {
    if (!entry.textContent) continue;
    const lower = entry.name.toLowerCase();
    if (lower.endsWith('default.prop') || lower.endsWith('prop.default') || lower.endsWith('build.prop')) {
      Object.assign(extractedProps, parsePropsText(entry.textContent));
    }
    if (lower.includes('recovery.fstab') || (lower.includes('fstab.') && !detectedFstabRaw)) {
      detectedFstabRaw = entry.textContent;
    }
  }

  const parsedFstab = detectedFstabRaw ? parseFstabText(detectedFstabRaw) : [];
  const dtbStrings = scanDtbStrings(dtbBuf);

  const segments: ImageSegment[] = [
    {
      id: 'header',
      label: `${magic} Header v${headerVersion}`,
      offset: 0,
      size: headerSize,
      alignedSize: alignUp(headerSize, pageSize),
      colorClass: 'bg-slate-700 dark:bg-slate-500',
      present: magic !== 'UNKNOWN',
    },
    {
      id: 'kernel',
      label: 'Kernel',
      offset: kernelOffset,
      size: kernelSize,
      alignedSize: alignUp(kernelSize, pageSize),
      colorClass: 'bg-teal-600 dark:bg-teal-500',
      present: kernelSize > 0,
    },
    {
      id: 'ramdisk',
      label: 'Ramdisk (CPIO)',
      offset: ramdiskOffset,
      size: ramdiskSize,
      alignedSize: alignUp(ramdiskSize, pageSize),
      colorClass: 'bg-sky-600 dark:bg-sky-500',
      present: ramdiskSize > 0,
    },
    {
      id: 'dtbo',
      label: 'Recovery DTBO',
      offset: recoveryDtboOffset,
      size: recoveryDtboSize,
      alignedSize: alignUp(recoveryDtboSize, pageSize),
      colorClass: 'bg-amber-600 dark:bg-amber-500',
      present: recoveryDtboSize > 0,
    },
    {
      id: 'dtb',
      label: 'Device Tree Blob (DTB)',
      offset: dtbOffset,
      size: dtbSize,
      alignedSize: alignUp(dtbSize, pageSize),
      colorClass: 'bg-indigo-600 dark:bg-indigo-500',
      present: dtbSize > 0,
    },
  ];

  const kernelOffsetRel = (kernelAddr - baseAddr) >>> 0;
  const ramdiskOffsetRel = (ramdiskAddr - baseAddr) >>> 0;
  const secondOffsetRel = (secondAddr - baseAddr) >>> 0;
  tagsOffset = (tagsAddr - baseAddr) >>> 0;

  return {
    fileName,
    fileSize: rawBuffer.length,
    sha256,
    magic,
    imageKind,
    headerVersion,
    headerSize,
    pageSize,
    osVersion,
    securityPatch,
    boardName,
    cmdline,
    baseAddr,
    kernelAddr,
    kernelOffset: kernelOffsetRel,
    kernelSize,
    kernelCompression: kernelInfo.compression,
    kernelArch: kernelInfo.arch,
    ramdiskAddr,
    ramdiskOffset: ramdiskOffsetRel,
    ramdiskSize,
    ramdiskCompression,
    secondAddr,
    secondOffset: secondOffsetRel,
    secondSize,
    tagsAddr,
    tagsOffset,
    dtbAddr,
    dtbOffset: dtbAddr ? ((dtbAddr - baseAddr) >>> 0) : 0x01f00000,
    dtbSize,
    recoveryDtboSize,
    recoveryDtboOffset,
    bootconfigSize,
    signatureSize,
    hasAvbFooter,
    avbOriginalImageSize,
    hasSprdDhtbHeader,
    sprdHeaderOffset,
    dtbStrings,
    segments,
    ramdiskEntries,
    extractedProps,
    detectedFstabRaw,
    parsedFstab,
    rawBuffers: {
      kernel: kernelBuf.length ? kernelBuf : undefined,
      ramdisk: ramdiskBuf.length ? ramdiskBuf : undefined,
      dtb: dtbBuf.length ? dtbBuf : undefined,
      dtbo: dtboBuf.length ? dtboBuf : undefined,
    },
    parseWarnings: warnings,
  };
}

export function isUnisocPlatformName(platform: string, cmdline = '', dtbStrings: string[] = []): boolean {
  const p = platform.toLowerCase();
  const c = cmdline.toLowerCase();
  const d = dtbStrings.join(' ').toLowerCase();
  return (
    p.startsWith('ums') ||
    p.startsWith('sp9') ||
    p.startsWith('sp7') ||
    p.startsWith('sc9') ||
    p.includes('sprd') ||
    p.includes('unisoc') ||
    c.includes('sprdboot') ||
    c.includes('unisoc') ||
    d.includes('sprd') ||
    d.includes('unisoc')
  );
}

export function deriveDeviceConfigFromParsed(parsed: ParsedBootImage): DeviceConfig {
  const props = parsed.extractedProps;
  const brand = (
    props['ro.product.brand'] ||
    props['ro.product.product.brand'] ||
    props['ro.product.vendor.brand'] ||
    props['ro.product.system_ext.brand'] ||
    'xiaomi'
  ).toLowerCase();
  const codename = (
    props['ro.product.device'] ||
    props['ro.product.product.device'] ||
    props['ro.product.vendor.device'] ||
    props['ro.product.system_ext.device'] ||
    parsed.boardName ||
    'marble'
  )
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_');
  const modelName =
    props['ro.product.model'] ||
    props['ro.product.product.model'] ||
    props['ro.product.vendor.model'] ||
    props['ro.product.system_ext.model'] ||
    codename.toUpperCase();
  const hardwareProp = props['ro.product.hardware'] || props['ro.hardware'] || '';
  const platformRaw =
    props['ro.board.platform'] ||
    (hardwareProp.includes('ums9230') ? 'ums9230' : '') ||
    'kalama';
  const platform = platformRaw.toLowerCase();
  const isUnisocPlatform =
    parsed.hasSprdDhtbHeader ||
    isUnisocPlatformName(platform, parsed.cmdline, parsed.dtbStrings) ||
    isUnisocPlatformName(hardwareProp) ||
    Boolean(props['ro.sprd.displayenhance']) ||
    parsed.ramdiskEntries.some((e) => e.name.includes('ums9') || e.name.includes('sprd'));

  const isAb =
    props['ro.build.ab_update'] === 'true' ||
    Boolean(props['ro.product.ab_ota_partitions']) ||
    parsed.cmdline.includes('slot_suffix') ||
    parsed.headerVersion >= 3;
  const isDynamic =
    props['ro.boot.dynamic_partitions'] === 'true' ||
    parsed.detectedFstabRaw.includes('logical') ||
    parsed.headerVersion >= 3;

  const detectedOsVersion =
    props['ro.product.build.version.release'] ||
    props['ro.build.version.release'] ||
    props['ro.system_ext.build.version.release'] ||
    parsed.osVersion ||
    '14.0.0';

  let partitionScheme: PartitionScheme = 'ab_dynamic';
  if (isAb && isDynamic) partitionScheme = 'ab_dynamic';
  else if (isAb && !isDynamic) partitionScheme = 'ab_legacy';
  else if (!isAb && isDynamic) partitionScheme = 'a_only_dynamic';
  else partitionScheme = 'a_only_legacy';

  const defaultFstab: FstabEntry[] =
    parsed.parsedFstab.length > 0
      ? parsed.parsedFstab
      : buildDefaultFstab(partitionScheme, platform, isUnisocPlatform);

  return {
    variant: 'twrp',
    variantBranch: 'twrp-12.1',
    brand,
    codename,
    modelName,
    platform,
    isUnisocPlatform,
    arch: parsed.kernelArch,
    partitionScheme,
    recoveryAsBoot: parsed.imageKind === 'boot',
    usesVendorBoot: parsed.imageKind === 'vendor_boot' || parsed.headerVersion >= 3,
    usesInitBoot: parsed.imageKind === 'init_boot',
    headerVersion: parsed.headerVersion,
    pageSize: parsed.pageSize,
    baseAddr: toHex(parsed.baseAddr),
    kernelOffset: toHex(parsed.kernelOffset),
    ramdiskOffset: toHex(parsed.ramdiskOffset),
    secondOffset: toHex(parsed.secondOffset),
    tagsOffset: toHex(parsed.tagsOffset),
    dtbOffset: toHex(parsed.dtbOffset || 0x01f00000),
    cmdline: parsed.cmdline || 'console=ttyMSM0,115200n8 androidboot.hardware=qcom',
    osVersion: detectedOsVersion,
    securityPatch: parsed.securityPatch || '2025-10-05',
    screenResolution: codename === 'd268' ? '720x1600' : '1080x2400',
    twTheme: codename === 'd268' ? 'portrait_mdpi' : 'portrait_hdpi',
    brightnessPath: isUnisocPlatform
      ? '/sys/class/backlight/sprd_backlight/brightness'
      : '/sys/class/backlight/panel0-backlight/brightness',
    includePrebuiltKernel: parsed.kernelSize > 0,
    includePrebuiltDtb: parsed.dtbSize > 0,
    supportCryptoFbe: true,
    useAdbSideload: true,
    enableMtp: true,
    useNtfs3g: true,
    disableVbmetaAvb: parsed.hasAvbFooter || isUnisocPlatform,
    sprdSignVbmeta: isUnisocPlatform,
    maintainer: 'recovery-builder',
    fstab: defaultFstab,
  };
}

export function buildDefaultFstab(
  scheme: PartitionScheme,
  platform: string,
  isUnisoc = false
): FstabEntry[] {
  const isAb = scheme === 'ab_dynamic' || scheme === 'ab_legacy';
  const isDynamic = scheme === 'ab_dynamic' || scheme === 'a_only_dynamic';
  const byName = isUnisoc || isUnisocPlatformName(platform)
    ? '/dev/block/by-name'
    : '/dev/block/bootdevice/by-name';
  const slotFlag = isAb ? ';slotselect' : '';

  const entries: FstabEntry[] = [];
  if (isDynamic) {
    entries.push(
      {
        id: 'f-system',
        mountPoint: '/system_root',
        fsType: 'ext4',
        blockDevice: 'system',
        flags: `ro,barrier=1,discard wait,logical,first_stage_mount${slotFlag}`,
        display: 'System',
        backup: false,
        wipeable: false,
        slotSelect: isAb,
        logical: true,
      },
      {
        id: 'f-vendor',
        mountPoint: '/vendor',
        fsType: 'ext4',
        blockDevice: 'vendor',
        flags: `ro,barrier=1,discard wait,logical,first_stage_mount${slotFlag}`,
        display: 'Vendor',
        backup: false,
        wipeable: false,
        slotSelect: isAb,
        logical: true,
      },
      {
        id: 'f-product',
        mountPoint: '/product',
        fsType: 'ext4',
        blockDevice: 'product',
        flags: `ro,barrier=1,discard wait,logical,first_stage_mount${slotFlag}`,
        display: 'Product',
        backup: false,
        wipeable: false,
        slotSelect: isAb,
        logical: true,
      }
    );
  } else {
    entries.push(
      {
        id: 'f-system',
        mountPoint: '/system_root',
        fsType: 'ext4',
        blockDevice: `${byName}/system`,
        flags: `flags=display="System";backup=1;wipeingui${slotFlag}`,
        display: 'System',
        backup: true,
        wipeable: true,
        slotSelect: isAb,
        logical: false,
      },
      {
        id: 'f-vendor',
        mountPoint: '/vendor',
        fsType: 'ext4',
        blockDevice: `${byName}/vendor`,
        flags: `flags=display="Vendor";backup=1${slotFlag}`,
        display: 'Vendor',
        backup: true,
        wipeable: false,
        slotSelect: isAb,
        logical: false,
      }
    );
  }

  entries.push(
    {
      id: 'f-boot',
      mountPoint: '/boot',
      fsType: 'emmc',
      blockDevice: `${byName}/boot`,
      flags: `flags=display="Boot";backup=1;flashimg=1${slotFlag}`,
      display: 'Boot',
      backup: true,
      wipeable: false,
      slotSelect: isAb,
      logical: false,
    },
    {
      id: 'f-vendor-boot',
      mountPoint: '/vendor_boot',
      fsType: 'emmc',
      blockDevice: `${byName}/vendor_boot`,
      flags: `flags=display="Vendor Boot";backup=1;flashimg=1${slotFlag}`,
      display: 'Vendor Boot',
      backup: true,
      wipeable: false,
      slotSelect: isAb,
      logical: false,
    },
    {
      id: 'f-dtbo',
      mountPoint: '/dtbo',
      fsType: 'emmc',
      blockDevice: `${byName}/dtbo`,
      flags: `flags=display="DTBO";backup=1;flashimg=1${slotFlag}`,
      display: 'DTBO',
      backup: true,
      wipeable: false,
      slotSelect: isAb,
      logical: false,
    },
    {
      id: 'f-metadata',
      mountPoint: '/metadata',
      fsType: 'ext4',
      blockDevice: `${byName}/metadata`,
      flags: 'flags=display="Metadata";backup=1;wipeingui',
      display: 'Metadata',
      backup: true,
      wipeable: true,
      slotSelect: false,
      logical: false,
    },
    {
      id: 'f-data',
      mountPoint: '/data',
      fsType: 'f2fs',
      blockDevice: `${byName}/userdata`,
      flags: `flags=display="Data";fileencryption=aes-256-xts:aes-256-cts:v2+inlinecrypt_optimized,keydirectory=/metadata/vold/metadata_encryption;wipeingui`,
      display: 'Data',
      backup: true,
      wipeable: true,
      slotSelect: false,
      logical: false,
    },
    {
      id: 'f-usbotg',
      mountPoint: '/usb_otg',
      fsType: 'auto',
      blockDevice: platform.startsWith('mt')
        ? '/dev/block/sdd1 /dev/block/sdd'
        : '/dev/block/sdg1 /dev/block/sdg',
      flags: 'flags=display="USB-OTG";storage;wipeingui;removable',
      display: 'USB-OTG',
      backup: false,
      wipeable: true,
      slotSelect: false,
      logical: false,
    }
  );

  return entries;
}

// ============================================================================
// Sample Binary Image Synthesizer (Produces 100% genuine ANDROID!/VNDRBOOT .img)
// ============================================================================

export interface SamplePresetMeta {
  id: string;
  title: string;
  subtitle: string;
  fileName: string;
}

export const SAMPLE_PRESETS: SamplePresetMeta[] = [
  {
    id: 'unisoc_sprd_ums9230',
    title: 'UNISOC T606 / 展锐平台 (ums9230)',
    subtitle: 'SPRD DHTB 签名头 · ANDROID! v2 · Dynamic A/B',
    fileName: 'recovery_sprd_ums9230.img',
  },
  {
    id: 'xiaomi_marble_v2',
    title: 'Redmi Note 12 Turbo (marble)',
    subtitle: 'Snapdragon 7+ Gen 2 · ANDROID! v2 · Dynamic A/B',
    fileName: 'recovery_marble_stock.img',
  },
  {
    id: 'oneplus_kalama_v4',
    title: 'OnePlus 11 / Ace 2 Pro (salami)',
    subtitle: 'Snapdragon 8 Gen 2 · VNDRBOOT v4 · GKI 5.15',
    fileName: 'vendor_boot_salami.img',
  },
  {
    id: 'redmi_mt6895_v3',
    title: 'Redmi K50 / Dimensity 8100 (rubens)',
    subtitle: 'MediaTek MT6895 · ANDROID! v3 · Virtual A/B',
    fileName: 'boot_rubens_gki.img',
  },
];

function buildCpioArchive(files: Array<{ name: string; content: string; mode?: number }>): Uint8Array {
  const chunks: Uint8Array[] = [];
  let total = 0;

  const pushAligned = (data: Uint8Array) => {
    chunks.push(data);
    total += data.length;
    const rem = total % 4;
    if (rem !== 0) {
      const pad = new Uint8Array(4 - rem);
      chunks.push(pad);
      total += pad.length;
    }
  };

  let inode = 1;
  for (const f of files) {
    const nameBytes = textEncoder.encode(f.name + '\0');
    const bodyBytes = textEncoder.encode(f.content);
    const mode = f.mode ?? 0o100644;
    const hdr =
      '070701' +
      (inode++).toString(16).padStart(8, '0') +
      mode.toString(16).padStart(8, '0') +
      '00000000' +
      '00000000' +
      '00000001' +
      '67554400' +
      bodyBytes.length.toString(16).padStart(8, '0') +
      '00000000' +
      '00000000' +
      '00000000' +
      '00000000' +
      nameBytes.length.toString(16).padStart(8, '0') +
      '00000000';

    chunks.push(textEncoder.encode(hdr));
    total += 110;
    pushAligned(nameBytes);
    if (bodyBytes.length > 0) {
      pushAligned(bodyBytes);
    }
  }

  const trailerName = textEncoder.encode('TRAILER!!!\0');
  const trailerHdr =
    '070701' +
    '00000000' +
    '00000000' +
    '00000000' +
    '00000000' +
    '00000001' +
    '00000000' +
    '00000000' +
    '00000000' +
    '00000000' +
    '00000000' +
    '00000000' +
    trailerName.length.toString(16).padStart(8, '0') +
    '00000000';
  chunks.push(textEncoder.encode(trailerHdr));
  total += 110;
  pushAligned(trailerName);

  // Pad to 512 bytes
  const blockRem = total % 512;
  if (blockRem !== 0) {
    chunks.push(new Uint8Array(512 - blockRem));
    total += 512 - blockRem;
  }

  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

function buildFakeArm64Kernel(size = 16384): Uint8Array {
  const k = new Uint8Array(size);
  k[0x38] = 0x41; // A
  k[0x39] = 0x52; // R
  k[0x3a] = 0x4d; // M
  k[0x3b] = 0x64; // d
  const banner = textEncoder.encode('Linux version 5.10.198-android12-9 (builder@aosp) #1 SMP PREEMPT');
  k.set(banner, 0x100);
  return gzipSync(k);
}

function buildFakeDtb(compatString: string): Uint8Array {
  const dtb = new Uint8Array(2048);
  dtb[0] = 0xd0;
  dtb[1] = 0x0d;
  dtb[2] = 0xfe;
  dtb[3] = 0xed;
  const txt = textEncoder.encode(compatString);
  dtb.set(txt, 128);
  return dtb;
}

export function synthesizeSampleBootImage(presetId: string): { buffer: Uint8Array; fileName: string } {
  if (presetId === 'unisoc_sprd_ums9230') {
    const pageSize = 2048;
    const props = [
      'ro.product.brand=unisoc',
      'ro.product.device=ums9230_1h10',
      'ro.product.model=SPRD-UMS9230',
      'ro.board.platform=ums9230',
      'ro.product.cpu.abi=arm64-v8a',
      'ro.build.ab_update=true',
      'ro.boot.dynamic_partitions=true',
      'ro.build.version.release=13',
    ].join('\n');

    const fstab = [
      '/system_root ext4 system flags=display="System";logical;slotselect',
      '/vendor ext4 vendor flags=display="Vendor";logical;slotselect',
      '/boot emmc /dev/block/by-name/boot flags=display="Boot";backup=1;flashimg=1;slotselect',
      '/recovery emmc /dev/block/by-name/recovery flags=display="Recovery";backup=1;flashimg=1;slotselect',
      '/metadata ext4 /dev/block/by-name/metadata flags=display="Metadata";backup=1;wipeingui',
      '/data f2fs /dev/block/by-name/userdata flags=display="Data";fileencryption=aes-256-xts:aes-256-cts:v2;wipeingui',
    ].join('\n');

    const cpio = buildCpioArchive([
      { name: 'init', content: '', mode: 0o100755 },
      { name: 'prop.default', content: props },
      { name: 'etc', content: '', mode: 0o040755 },
      { name: 'etc/recovery.fstab', content: fstab },
      {
        name: 'init.recovery.ums9230_1h10.rc',
        content: 'on init\n    setprop sys.usb.controller musb-hdrc.0.auto\n    setprop sys.usb.configfs 1\n',
      },
    ]);

    const kernel = buildFakeArm64Kernel(12288);
    const ramdisk = gzipSync(cpio);
    const dtb = buildFakeDtb('sprd,ums9230_1h10\0sprd,s9863a\0unisoc,sharkl6');

    const hdrAligned = pageSize;
    const kernelAligned = alignUp(kernel.length, pageSize);
    const ramdiskAligned = alignUp(ramdisk.length, pageSize);
    const dtbAligned = alignUp(dtb.length, pageSize);
    const dhtbPrefix = 512;
    const total = dhtbPrefix + hdrAligned + kernelAligned + ramdiskAligned + dtbAligned + 64;

    const out = new Uint8Array(total);
    // Write 512-byte SPRD DHTB secure header
    out.set(textEncoder.encode('DHTB'), 0);

    const imgView = new DataView(out.buffer, dhtbPrefix);
    out.set(textEncoder.encode('ANDROID!'), dhtbPrefix);
    imgView.setUint32(8, kernel.length, true);
    imgView.setUint32(12, 0x00008000, true);
    imgView.setUint32(16, ramdisk.length, true);
    imgView.setUint32(20, 0x05400000, true);
    imgView.setUint32(24, 0, true);
    imgView.setUint32(28, 0x00f00000, true);
    imgView.setUint32(32, 0x00000100, true);
    imgView.setUint32(36, pageSize, true);
    imgView.setUint32(40, 2, true);
    imgView.setUint32(44, encodeOsVersion(13, 0, 0, 2025, 6), true);
    out.set(textEncoder.encode('ums9230_1h10'), dhtbPrefix + 48);
    out.set(
      textEncoder.encode('console=ttyS1,115200n8 sprdboot.mode=recovery androidboot.hardware=ums9230_1h10'),
      dhtbPrefix + 64
    );
    imgView.setUint32(1648, dtb.length, true);
    imgView.setUint32(1652, 0x01f00000, true);

    out.set(kernel, dhtbPrefix + hdrAligned);
    out.set(ramdisk, dhtbPrefix + hdrAligned + kernelAligned);
    out.set(dtb, dhtbPrefix + hdrAligned + kernelAligned + ramdiskAligned);
    out.set(textEncoder.encode('AVBf'), total - 64);

    return { buffer: out, fileName: 'recovery_sprd_ums9230.img' };
  }

  if (presetId === 'oneplus_kalama_v4') {
    const pageSize = 4096;
    const props = [
      'ro.product.brand=OnePlus',
      'ro.product.device=salami',
      'ro.product.model=PHB110',
      'ro.board.platform=kalama',
      'ro.product.cpu.abi=arm64-v8a',
      'ro.build.ab_update=true',
      'ro.boot.dynamic_partitions=true',
      'ro.virtual_ab.enabled=true',
      'ro.build.version.release=14',
    ].join('\n');

    const fstab = [
      '# Android fstab for kalama',
      'system /system ext4 ro,barrier=1,discard wait,slotselect,avb=vbmeta_system,logical,first_stage_mount',
      'vendor /vendor ext4 ro,barrier=1,discard wait,slotselect,avb,logical,first_stage_mount',
      'product /product ext4 ro,barrier=1,discard wait,slotselect,avb,logical,first_stage_mount',
      '/dev/block/bootdevice/by-name/metadata /metadata ext4 noatime,nosuid,nodev,discard wait,check,first_stage_mount',
      '/dev/block/bootdevice/by-name/userdata /data f2fs noatime,nosuid,nodev,discard wait,check,fileencryption=aes-256-xts:aes-256-cts:v2+inlinecrypt_optimized',
    ].join('\n');

    const cpio = buildCpioArchive([
      { name: 'system', content: '', mode: 0o040755 },
      { name: 'system/etc', content: '', mode: 0o040755 },
      { name: 'system/etc/ramdisk', content: '', mode: 0o040755 },
      { name: 'system/etc/ramdisk/build.prop', content: props },
      { name: 'vendor/etc/fstab.qcom', content: fstab },
      { name: 'init.recovery.qcom.rc', content: 'on init\n    setprop sys.usb.configfs 1\n' },
    ]);
    const ramdisk = gzipSync(cpio);
    const dtb = buildFakeDtb('qcom,kalama-mtp\0qualcomm,kalama\0oneplus,salami');

    const hdrAligned = pageSize;
    const ramdiskAligned = alignUp(ramdisk.length, pageSize);
    const dtbAligned = alignUp(dtb.length, pageSize);
    const total = hdrAligned + ramdiskAligned + dtbAligned + 64;
    const out = new Uint8Array(total);
    const view = new DataView(out.buffer);

    out.set(textEncoder.encode('VNDRBOOT'), 0);
    view.setUint32(8, 4, true); // header_version = 4
    view.setUint32(12, pageSize, true);
    view.setUint32(16, 0x00008000, true);
    view.setUint32(20, 0x01000000, true);
    view.setUint32(24, ramdisk.length, true);
    out.set(
      textEncoder.encode('console=ttyMSM0,115200n8 androidboot.hardware=qcom androidboot.boot_devices=soc/1d84000.ufshc'),
      28
    );
    view.setUint32(2076, 0x00000100, true);
    out.set(textEncoder.encode('salami'), 2080);
    view.setUint32(2096, 2128, true); // header_size
    view.setUint32(2100, dtb.length, true); // dtb_size
    view.setUint32(2104, 0x01f00000, true); // dtb_addr lo
    view.setUint32(2124, 256, true); // bootconfig_size

    out.set(ramdisk, hdrAligned);
    out.set(dtb, hdrAligned + ramdiskAligned);
    out.set(textEncoder.encode('AVBf'), total - 64);

    return { buffer: out, fileName: 'vendor_boot_salami.img' };
  }

  if (presetId === 'redmi_mt6895_v3') {
    const pageSize = 4096;
    const props = [
      'ro.product.brand=Redmi',
      'ro.product.device=rubens',
      'ro.product.model=22041211AC',
      'ro.board.platform=mt6895',
      'ro.product.cpu.abi=arm64-v8a',
      'ro.build.ab_update=true',
      'ro.boot.dynamic_partitions=true',
      'ro.build.version.release=14',
    ].join('\n');

    const cpio = buildCpioArchive([
      { name: 'prop.default', content: props },
      {
        name: 'etc/recovery.fstab',
        content:
          '/system_root ext4 system flags=display="System";logical;slotselect\n/vendor ext4 vendor flags=display="Vendor";logical;slotselect\n/data f2fs /dev/block/by-name/userdata flags=display="Data";wipeingui\n',
      },
      { name: 'init.recovery.mt6895.rc', content: 'on boot\n    start health-hal-2-1\n' },
    ]);
    const kernel = buildFakeArm64Kernel(12288);
    const ramdisk = gzipSync(cpio);

    const hdrAligned = pageSize;
    const kernelAligned = alignUp(kernel.length, pageSize);
    const ramdiskAligned = alignUp(ramdisk.length, pageSize);
    const total = hdrAligned + kernelAligned + ramdiskAligned + 64;
    const out = new Uint8Array(total);
    const view = new DataView(out.buffer);

    out.set(textEncoder.encode('ANDROID!'), 0);
    view.setUint32(8, kernel.length, true);
    view.setUint32(12, ramdisk.length, true);
    view.setUint32(16, encodeOsVersion(14, 0, 0, 2025, 8), true);
    view.setUint32(20, 1580, true);
    view.setUint32(40, 3, true); // header_version = 3
    out.set(
      textEncoder.encode('bootopt=64S3,32N2,64N2 androidboot.selinux=permissive buildvariant=user'),
      44
    );

    out.set(kernel, hdrAligned);
    out.set(ramdisk, hdrAligned + kernelAligned);
    out.set(textEncoder.encode('AVBf'), total - 64);

    return { buffer: out, fileName: 'boot_rubens_gki.img' };
  }

  // Default: xiaomi_marble_v2 (ANDROID! Header v2 with DTB + Kernel + Ramdisk)
  const pageSize = 4096;
  const props = [
    'ro.product.brand=Xiaomi',
    'ro.product.device=marble',
    'ro.product.model=23049PCD8G',
    'ro.board.platform=taro',
    'ro.product.cpu.abi=arm64-v8a',
    'ro.build.ab_update=true',
    'ro.boot.dynamic_partitions=true',
    'ro.virtual_ab.enabled=true',
    'ro.build.version.release=14',
  ].join('\n');

  const fstab = [
    '/system_root ext4 system flags=display="System";logical;slotselect',
    '/vendor ext4 vendor flags=display="Vendor";logical;slotselect',
    '/product ext4 product flags=display="Product";logical;slotselect',
    '/boot emmc /dev/block/bootdevice/by-name/boot flags=display="Boot";backup=1;flashimg=1;slotselect',
    '/vendor_boot emmc /dev/block/bootdevice/by-name/vendor_boot flags=display="Vendor Boot";backup=1;flashimg=1;slotselect',
    '/dtbo emmc /dev/block/bootdevice/by-name/dtbo flags=display="DTBO";backup=1;flashimg=1;slotselect',
    '/metadata ext4 /dev/block/bootdevice/by-name/metadata flags=display="Metadata";backup=1;wipeingui',
    '/data f2fs /dev/block/bootdevice/by-name/userdata flags=display="Data";fileencryption=aes-256-xts:aes-256-cts:v2+inlinecrypt_optimized;wipeingui',
  ].join('\n');

  const cpio = buildCpioArchive([
    { name: 'init', content: '', mode: 0o100755 },
    { name: 'sbin', content: '', mode: 0o040755 },
    { name: 'sbin/recovery', content: '# recovery binary stub', mode: 0o100755 },
    { name: 'default.prop', content: props },
    { name: 'etc', content: '', mode: 0o040755 },
    { name: 'etc/recovery.fstab', content: fstab },
    { name: 'init.recovery.qcom.rc', content: 'on early-init\n    start ueventd\n' },
  ]);

  const kernel = buildFakeArm64Kernel(16384);
  const ramdisk = gzipSync(cpio);
  const dtb = buildFakeDtb('qcom,cape-mtp\0qualcomm,cape\0xiaomi,marble');

  const hdrAligned = pageSize;
  const kernelAligned = alignUp(kernel.length, pageSize);
  const ramdiskAligned = alignUp(ramdisk.length, pageSize);
  const dtbAligned = alignUp(dtb.length, pageSize);
  const total = hdrAligned + kernelAligned + ramdiskAligned + dtbAligned + 64;

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);

  out.set(textEncoder.encode('ANDROID!'), 0);
  view.setUint32(8, kernel.length, true);
  view.setUint32(12, 0x00008000, true);
  view.setUint32(16, ramdisk.length, true);
  view.setUint32(20, 0x01000000, true);
  view.setUint32(24, 0, true);
  view.setUint32(28, 0x00f00000, true);
  view.setUint32(32, 0x00000100, true);
  view.setUint32(36, pageSize, true);
  view.setUint32(40, 2, true); // header_version = 2
  view.setUint32(44, encodeOsVersion(14, 0, 0, 2025, 10), true);
  out.set(textEncoder.encode('marble'), 48);
  out.set(
    textEncoder.encode(
      'console=ttyMSM0,115200n8 androidboot.hardware=qcom androidboot.console=ttyMSM0 msm_rtb.filter=0x237'
    ),
    64
  );
  view.setUint32(1648, dtb.length, true);
  view.setUint32(1652, 0x01f00000, true);

  out.set(kernel, hdrAligned);
  out.set(ramdisk, hdrAligned + kernelAligned);
  out.set(dtb, hdrAligned + kernelAligned + ramdiskAligned);
  out.set(textEncoder.encode('AVBf'), total - 64);

  return { buffer: out, fileName: 'recovery_marble_stock.img' };
}
