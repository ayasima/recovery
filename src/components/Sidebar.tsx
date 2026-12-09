import React, { useRef, useState } from 'react';
import { Check, Download, Moon, Sun, Upload } from 'lucide-react';
import { SAMPLE_PRESETS } from '../lib/bootImageParser';
import type { ParsedBootImage } from '../types/recovery';
import type { WorkbenchStage } from './TopBar';

export interface BuiltRecoveryArtifact {
  id: string;
  label: string;
  fileName: string;
  sizeBytes: number;
  href: string;
}

interface SidebarProps {
  activeStage: WorkbenchStage;
  onSelectStage: (stage: WorkbenchStage) => void;
  parsed: ParsedBootImage | null;
  activePresetId: string | null;
  hasWorkspaceDump: boolean;
  builtRecoveries: BuiltRecoveryArtifact[];
  isParsing: boolean;
  onUploadFile: (file: File) => void;
  onLoadPreset: (presetId: string) => void;
  onLoadWorkspaceDump: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

const STAGES: Array<{ id: WorkbenchStage; index: string; title: string; subtitle: string }> = [
  { id: 'inspect', index: '01.', title: '镜像解析与解包', subtitle: 'Header / Ramdisk / DTB' },
  { id: 'configure', index: '02.', title: '硬件与分区重构', subtitle: '变体参数 / recovery.fstab' },
  { id: 'tree', index: '03.', title: '设备树代码预览', subtitle: 'BoardConfig / device.mk' },
  { id: 'github', index: '04.', title: 'GitHub 自动打包', subtitle: 'Actions 工作流与 ZIP 导出' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function Sidebar({
  activeStage,
  onSelectStage,
  parsed,
  activePresetId,
  hasWorkspaceDump,
  builtRecoveries,
  isParsing,
  onUploadFile,
  onLoadPreset,
  onLoadWorkspaceDump,
  isDark,
  onToggleTheme,
}: SidebarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadFile(file);
  };

  return (
    <aside className="w-full lg:w-[272px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-col gap-6 p-5">
        {/* Upload Dropzone */}
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              原厂镜像输入
            </h2>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? '切换为浅色模式' : '切换为深色模式'}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`rounded-lg border border-dashed p-4 text-center transition-colors ${
              isDragging
                ? 'border-teal-600 bg-teal-50/70 dark:border-teal-400 dark:bg-teal-950/30'
                : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-950/40 dark:hover:border-slate-600'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".img,.bin,.zip"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadFile(file);
                e.target.value = '';
              }}
            />
            <Upload className="mx-auto mb-2 h-5 w-5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              拖拽或选择手机镜像文件
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              支持 .img / .bin / .zip (boot / recovery / vendor_boot)
            </p>
            <button
              type="button"
              disabled={isParsing}
              onClick={() => inputRef.current?.click()}
              className="mt-3 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              {isParsing ? '正在解析二进制...' : '上传本地镜像 (.img/.zip)'}
            </button>
          </div>
        </div>

        {/* Workspace Real Dump Quick Load */}
        {hasWorkspaceDump && (
          <div>
            <h3 className="mb-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              工作区实机分区备份
            </h3>
            <button
              type="button"
              disabled={isParsing}
              onClick={onLoadWorkspaceDump}
              className={`flex w-full flex-col items-start rounded-md border px-3 py-2 text-left transition-colors ${
                activePresetId === 'workspace_vendor_boot'
                  ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30'
                  : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70'
              }`}
            >
              <span className="w-full truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                Philips S6205 (D268) 实机镜像
              </span>
              <span className="mt-0.5 w-full truncate text-[11px] text-slate-500 dark:text-slate-400">
                vendor_boot_a.zip · VNDRBOOT v4 · Android 13
              </span>
            </button>
          </div>
        )}

        {/* Built S6205 Recovery Images Download */}
        {builtRecoveries.length > 0 && (
          <div>
            <h3 className="mb-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              已编译 Recovery 成品下载
            </h3>
            <div className="flex flex-col gap-1.5">
              {builtRecoveries.map((item) => (
                <a
                  key={item.id}
                  href={item.href}
                  download={item.fileName}
                  className="flex items-center justify-between gap-2 rounded-md border border-teal-200 bg-teal-50/60 px-3 py-2 text-left transition-colors hover:bg-teal-100/70 dark:border-teal-800 dark:bg-teal-950/30 dark:hover:bg-teal-900/40"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-teal-900 dark:text-teal-200">
                      {item.label}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-teal-700 dark:text-teal-400">
                      {item.fileName} · {formatBytes(item.sizeBytes)}
                    </div>
                  </div>
                  <Download className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-300" aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Sample Firmware Presets */}
        <div>
          <h3 className="mb-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            示例固件模板
          </h3>
          <div className="flex flex-col gap-1.5">
            {SAMPLE_PRESETS.map((preset) => {
              const selected = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onLoadPreset(preset.id)}
                  className={`flex flex-col items-start rounded-md border px-3 py-2 text-left transition-colors ${
                    selected
                      ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30'
                      : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span className="w-full truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {preset.title}
                  </span>
                  <span className="mt-0.5 w-full truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {preset.subtitle}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Pipeline Stages */}
        <div>
          <h3 className="mb-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            移植工作流
          </h3>
          <div className="flex flex-col gap-1">
            {STAGES.map((stage) => {
              const active = activeStage === stage.id;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => onSelectStage(stage.id)}
                  className={`flex items-center justify-between rounded-md px-3 py-2 text-left transition-colors ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold">
                      {stage.index} {stage.title}
                    </div>
                    <div
                      className={`truncate text-[11px] ${
                        active
                          ? 'text-slate-300 dark:text-slate-600'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {stage.subtitle}
                    </div>
                  </div>
                  {parsed && stage.id === 'inspect' && (
                    <Check
                      className={`h-3.5 w-3.5 shrink-0 ${
                        active ? 'text-teal-300 dark:text-teal-700' : 'text-teal-600 dark:text-teal-400'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Parsed Summary Facts */}
        {parsed && (
          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <h3 className="mb-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
              当前镜像摘要
            </h3>
            <dl className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">文件名</dt>
                <dd className="max-w-[145px] truncate font-mono text-slate-900 dark:text-slate-100" title={parsed.fileName}>
                  {parsed.fileName}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">大小</dt>
                <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatBytes(parsed.fileSize)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">头部魔数</dt>
                <dd className="font-mono text-slate-900 dark:text-slate-100">
                  {parsed.magic} v{parsed.headerVersion}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">页大小</dt>
                <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {parsed.pageSize} B
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">系统 / 补丁</dt>
                <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {parsed.osVersion} / {parsed.securityPatch.slice(0, 7)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">SHA-256</dt>
                <dd className="font-mono text-slate-700 dark:text-slate-300" title={parsed.sha256}>
                  {parsed.sha256.slice(0, 12)}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </div>
    </aside>
  );
}
