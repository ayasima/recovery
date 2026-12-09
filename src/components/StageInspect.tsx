import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Download, FileText, Folder, Search } from 'lucide-react';
import { toHex } from '../lib/bootImageParser';
import type { CpioEntry, ParsedBootImage } from '../types/recovery';

interface StageInspectProps {
  parsed: ParsedBootImage | null;
  onProceedToConfigure: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function downloadUint8Array(data: Uint8Array, filename: string) {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const blob = new Blob([copy.buffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function StageInspect({ parsed, onProceedToConfigure }: StageInspectProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEntry, setSelectedEntry] = useState<CpioEntry | null>(null);

  const propEntries = useMemo(() => {
    if (!parsed) return [];
    return Object.entries(parsed.extractedProps);
  }, [parsed]);

  const filteredRamdiskEntries = useMemo(() => {
    if (!parsed) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return parsed.ramdiskEntries;
    return parsed.ramdiskEntries.filter((e) => e.name.toLowerCase().includes(q));
  }, [parsed, searchQuery]);

  if (!parsed) {
    return (
      <div className="flex min-h-[420px] flex-col items-center justify-center rounded-lg border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          尚未载入镜像文件
        </h2>
        <p className="mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
          请在左侧上传手机原厂 recovery.img、boot.img 或 vendor_boot.img，或直接点击示例固件模板开始解析。
        </p>
      </div>
    );
  }

  const totalSegmentSpan = parsed.segments.reduce((acc, s) => (s.present ? acc + s.alignedSize : acc), 0) || 1;
  const activeEntry =
    selectedEntry && parsed.ramdiskEntries.some((e) => e.name === selectedEntry.name)
      ? selectedEntry
      : parsed.ramdiskEntries.find((e) => e.textContent) || null;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            01. 镜像头解析与 Ramdisk 解包
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {parsed.fileName} · {parsed.magic} Header v{parsed.headerVersion} · {parsed.imageKind} · SHA-256 {parsed.sha256.slice(0, 16)}
          </p>
        </div>
        <button
          type="button"
          onClick={onProceedToConfigure}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 whitespace-nowrap shrink-0"
        >
          <span>进入分区与参数重构</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Warnings if any */}
      {parsed.parseWarnings.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-4 dark:border-amber-800/80 dark:bg-amber-950/30">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            <div className="space-y-1 text-xs text-amber-900 dark:text-amber-200">
              {parsed.parseWarnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4-Column Metric Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">镜像头结构</div>
          <div className="mt-1.5 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100">
            {parsed.magic} v{parsed.headerVersion}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Page {parsed.pageSize} B · Base {toHex(parsed.baseAddr)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">内核镜像 (Kernel)</div>
          <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {parsed.kernelSize > 0 ? formatBytes(parsed.kernelSize) : '未包含 (GKI 分离)'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {parsed.kernelArch} · {parsed.kernelCompression}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Ramdisk 解包结果</div>
          <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {parsed.ramdiskEntries.length} 个 CPIO 条目
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {formatBytes(parsed.ramdiskSize)} · {parsed.ramdiskCompression}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">签名校验与设备树 DTB</div>
          <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {parsed.hasSprdDhtbHeader
              ? 'SPRD DHTB + AVB'
              : parsed.hasAvbFooter
              ? 'AVB2 Footer 存在'
              : '无 AVB Footer'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {parsed.hasSprdDhtbHeader ? '已剥离 512B 展锐签名头 · ' : ''}
            DTB {parsed.dtbSize > 0 ? formatBytes(parsed.dtbSize) : '未嵌入'} · Fstab {parsed.parsedFstab.length} 项
          </div>
        </div>
      </div>

      {/* Binary Layout Map & Segment Table */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              二进制段偏移与提取
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              按 Page Size ({parsed.pageSize} Bytes) 页对齐计算的物理段布局，可直接提取二进制段用于设备树预编译目录
            </p>
          </div>
        </div>

        {/* Proportional Bar */}
        <div className="mb-4 flex h-3 w-full overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
          {parsed.segments
            .filter((s) => s.present)
            .map((seg) => {
              const pct = Math.max(4, (seg.alignedSize / totalSegmentSpan) * 100);
              return (
                <div
                  key={seg.id}
                  style={{ width: `${pct}%` }}
                  title={`${seg.label}: ${formatBytes(seg.size)}`}
                  className={`${seg.colorClass} border-r border-white/40 last:border-r-0 dark:border-slate-950/40`}
                />
              );
            })}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-medium">镜像分段</th>
                <th className="py-2.5 px-4 font-medium">物理偏移</th>
                <th className="py-2.5 px-4 text-right font-medium">实际字节</th>
                <th className="py-2.5 px-4 text-right font-medium">对齐占用</th>
                <th className="py-2.5 pl-4 text-right font-medium">二进制提取</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {parsed.segments.map((seg) => {
                const rawBuf =
                  seg.id === 'kernel'
                    ? parsed.rawBuffers.kernel
                    : seg.id === 'ramdisk'
                    ? parsed.rawBuffers.ramdisk
                    : seg.id === 'dtb'
                    ? parsed.rawBuffers.dtb
                    : seg.id === 'dtbo'
                    ? parsed.rawBuffers.dtbo
                    : undefined;

                const downloadName =
                  seg.id === 'kernel'
                    ? 'Image.gz'
                    : seg.id === 'ramdisk'
                    ? 'ramdisk.cpio.gz'
                    : seg.id === 'dtb'
                    ? 'dtb.img'
                    : 'dtbo.img';

                return (
                  <tr key={seg.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-2">
                        <span className={`inline-block h-2.5 w-2.5 rounded-xs ${seg.colorClass}`} aria-hidden="true" />
                        <span>{seg.label}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {seg.present ? toHex(seg.offset) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {seg.present ? `${seg.size.toLocaleString()} B` : '0 B'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {seg.present ? formatBytes(seg.alignedSize) : '—'}
                    </td>
                    <td className="py-2.5 pl-4 text-right">
                      {rawBuf && rawBuf.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => downloadUint8Array(rawBuf, downloadName)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                          <span>{downloadName}</span>
                        </button>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-600">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Two-Column Details: Boot Parameters + Extracted Props */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            内核加载地址与启动命令行
          </h2>
          <dl className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {[
              ['BOARD_KERNEL_BASE', toHex(parsed.baseAddr)],
              ['BOARD_KERNEL_OFFSET', toHex(parsed.kernelOffset)],
              ['BOARD_RAMDISK_OFFSET', toHex(parsed.ramdiskOffset)],
              ['BOARD_TAGS_OFFSET', toHex(parsed.tagsOffset)],
              ['BOARD_DTB_OFFSET', toHex(parsed.dtbOffset)],
              ['OS Version / Patch', `${parsed.osVersion} / ${parsed.securityPatch}`],
              ['DTB 兼容节点', parsed.dtbStrings.length > 0 ? parsed.dtbStrings.join(' · ') : '未检测到 FDT 节点'],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-4 py-2">
                <dt className="font-mono text-slate-500 dark:text-slate-400">{k}</dt>
                <dd className="truncate font-mono tabular-nums text-slate-900 dark:text-slate-100" title={v}>
                  {v}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-4">
            <div className="mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              BOARD_KERNEL_CMDLINE
            </div>
            <pre className="overflow-x-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
              {parsed.cmdline || '(空命令行)'}
            </pre>
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Ramdisk 提取属性 (default.prop / build.prop)
            </h2>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {propEntries.length} 项
            </span>
          </div>
          {propEntries.length > 0 ? (
            <div className="max-h-64 overflow-y-auto rounded-md border border-slate-200 dark:border-slate-800">
              <table className="w-full border-collapse text-left text-xs">
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {propEntries.map(([k, v]) => (
                    <tr key={k} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-1.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                        {k}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-[11px] font-medium text-slate-900 dark:text-slate-100">
                        {v}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-md border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              当前镜像 Ramdisk 中未提取到 .prop 属性文件，可在下一步“分区重构”中手动填写机型参数。
            </p>
          )}
        </section>
      </div>

      {/* CPIO Ramdisk Explorer */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Ramdisk CPIO 文件系统浏览
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              点击文本配置文件（如 .prop / .fstab / .rc）可实时预览内容
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="过滤 Ramdisk 路径..."
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        {filteredRamdiskEntries.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="max-h-72 overflow-y-auto rounded-md border border-slate-200 lg:col-span-5 dark:border-slate-800">
              <ul className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {filteredRamdiskEntries.map((entry) => {
                  const selected = activeEntry?.name === entry.name;
                  return (
                    <li key={entry.name}>
                      <button
                        type="button"
                        onClick={() => setSelectedEntry(entry)}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors ${
                          selected
                            ? 'bg-teal-50 text-teal-900 dark:bg-teal-950/40 dark:text-teal-200'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {entry.isDir ? (
                            <Folder className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                          )}
                          <span className="truncate font-mono text-[11px]">{entry.name}</span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                          {entry.isDir ? 'DIR' : formatBytes(entry.size)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="lg:col-span-7">
              <div className="flex h-72 flex-col overflow-hidden rounded-md border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                    {activeEntry ? activeEntry.name : '未选择文件'}
                  </span>
                  {activeEntry && (
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">
                      {activeEntry.size} Bytes
                    </span>
                  )}
                </div>
                <pre className="flex-1 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200">
                  {activeEntry?.textContent ||
                    (activeEntry
                      ? activeEntry.isDir
                        ? '(目录节点)'
                        : '(二进制可执行文件或非文本条目，已保留于原始 ramdisk 缓冲区)'
                      : '请选择左侧文件查看内容')}
                </pre>
              </div>
            </div>
          </div>
        ) : (
          <p className="rounded-md border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
            没有匹配的 Ramdisk 文件条目。
          </p>
        )}
      </section>
    </div>
  );
}
