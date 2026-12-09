import { useState } from 'react';
import { ArrowRight, Check, Copy, Download, FileCode2, RotateCcw } from 'lucide-react';
import type { DeviceConfig, GeneratedFile, ParsedBootImage } from '../types/recovery';

interface StageTreeProps {
  files: GeneratedFile[];
  overrides: Record<string, string>;
  onUpdateOverride: (path: string, content: string) => void;
  onResetOverride: (path: string) => void;
  config: DeviceConfig;
  parsed: ParsedBootImage | null;
  onProceedToGitHub: () => void;
}

export function StageTree({
  files,
  overrides,
  onUpdateOverride,
  onResetOverride,
  config,
  parsed,
  onProceedToGitHub,
}: StageTreeProps) {
  const [selectedPath, setSelectedPath] = useState<string>(files[0]?.path || '');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const activeFile = files.find((f) => f.path === selectedPath) || files[0];
  const currentContent = activeFile ? (overrides[activeFile.path] ?? activeFile.content) : '';
  const isModified = activeFile ? overrides[activeFile.path] !== undefined : false;

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(currentContent);
      setCopiedPath(activeFile.path);
      setTimeout(() => setCopiedPath(null), 1600);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownloadSingle = () => {
    if (!activeFile) return;
    const blob = new Blob([currentContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const prebuiltItems: Array<{ name: string; size: number }> = [];
  if (parsed) {
    if (parsed.rawBuffers.kernel && config.includePrebuiltKernel) {
      prebuiltItems.push({
        name: `device/${config.brand}/${config.codename}/prebuilt/${
          config.arch === 'arm64' ? 'Image.gz' : 'zImage'
        }`,
        size: parsed.rawBuffers.kernel.length,
      });
    }
    if (parsed.rawBuffers.dtb && config.includePrebuiltDtb) {
      prebuiltItems.push({
        name: `device/${config.brand}/${config.codename}/prebuilt/dtb.img`,
        size: parsed.rawBuffers.dtb.length,
      });
    }
    if (parsed.rawBuffers.dtbo) {
      prebuiltItems.push({
        name: `device/${config.brand}/${config.codename}/prebuilt/dtbo.img`,
        size: parsed.rawBuffers.dtbo.length,
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            03. 设备树文件重构与代码预览
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            输出路径 device/{config.brand}/{config.codename} · 支持在线微调任意 Makefile 后直接打入 GitHub 工程包
          </p>
        </div>
        <button
          type="button"
          onClick={onProceedToGitHub}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 whitespace-nowrap shrink-0"
        >
          <span>前往 GitHub Actions 打包</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 overflow-hidden rounded-lg border border-slate-200 bg-white lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        {/* File Tree Explorer */}
        <div className="border-b border-slate-200 bg-slate-50/70 lg:col-span-4 lg:border-b-0 lg:border-r dark:border-slate-800 dark:bg-slate-950/60">
          <div className="border-b border-slate-200 px-4 py-3 text-xs font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
            生成文件清单 ({files.length})
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {files.map((file) => {
              const selected = activeFile?.path === file.path;
              const modified = overrides[file.path] !== undefined;
              return (
                <li key={file.path}>
                  <button
                    type="button"
                    onClick={() => setSelectedPath(file.path)}
                    className={`flex w-full items-start gap-2.5 px-4 py-2.5 text-left transition-colors ${
                      selected
                        ? 'bg-white text-teal-800 dark:bg-slate-900 dark:text-teal-300'
                        : 'text-slate-700 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-900/60'
                    }`}
                  >
                    <FileCode2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-xs font-medium">{file.name}</span>
                        {modified && (
                          <span className="shrink-0 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                            已修改
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {file.path}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>

          {prebuiltItems.length > 0 && (
            <div className="border-t border-slate-200 p-4 dark:border-slate-800">
              <div className="mb-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                随包提取的预编译二进制
              </div>
              <ul className="space-y-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                {prebuiltItems.map((item) => (
                  <li key={item.name} className="flex items-center justify-between gap-2">
                    <span className="truncate" title={item.name}>
                      {item.name.split('/').slice(-2).join('/')}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {(item.size / 1024).toFixed(1)} KB
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Code Editor Pane */}
        <div className="flex flex-col lg:col-span-8">
          {activeFile && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {activeFile.path}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {activeFile.description}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isModified && (
                    <button
                      type="button"
                      onClick={() => onResetOverride(activeFile.path)}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>还原</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {copiedPath === activeFile.path ? (
                      <>
                        <Check className="h-3 w-3 text-teal-600" aria-hidden="true" />
                        <span>已复制</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>复制</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadSingle}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    <span>下载</span>
                  </button>
                </div>
              </div>

              <textarea
                spellCheck={false}
                value={currentContent}
                onChange={(e) => onUpdateOverride(activeFile.path, e.target.value)}
                className="min-h-[500px] w-full flex-1 resize-y bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 focus:outline-none"
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
