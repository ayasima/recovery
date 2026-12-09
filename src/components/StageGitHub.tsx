import { useState } from 'react';
import { Check, Copy, Download, GitBranch, PackageCheck, Terminal } from 'lucide-react';
import type { DeviceConfig, GeneratedFile, GitHubPackConfig } from '../types/recovery';

interface StageGitHubProps {
  config: DeviceConfig;
  packConfig: GitHubPackConfig;
  onChangePackConfig: (next: GitHubPackConfig) => void;
  workflowFile: GeneratedFile;
  pushScriptFile: GeneratedFile;
  totalFilesCount: number;
  onExportZip: () => void;
}

export function StageGitHub({
  config,
  packConfig,
  onChangePackConfig,
  workflowFile,
  pushScriptFile,
  totalFilesCount,
  onExportZip,
}: StageGitHubProps) {
  const [activeTab, setActiveTab] = useState<'workflow' | 'script'>('workflow');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const update = <K extends keyof GitHubPackConfig>(key: K, value: GitHubPackConfig[K]) => {
    onChangePackConfig({ ...packConfig, [key]: value });
  };

  const quickCliCommand = `unzip ${config.codename}-${config.variant}-github-tree.zip -d ${packConfig.repoName} && cd ${packConfig.repoName} && chmod +x scripts/push-to-github.sh && ./scripts/push-to-github.sh`;

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const shownFile = activeTab === 'workflow' ? workflowFile : pushScriptFile;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            04. GitHub Actions 自动编译与工程打包
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            生成完整的 .github/workflows/build-recovery.yml 云端编译流水线，一键打包可推送仓库
          </p>
        </div>
        <button
          type="button"
          onClick={onExportZip}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>下载 GitHub 完整工程包 (.zip)</span>
        </button>
      </div>

      {/* CI & Repo Configuration */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="rounded-lg border border-slate-200 bg-white p-5 xl:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              仓库与云端编译参数
            </h2>
          </div>

          <div className="space-y-4 text-xs">
            <label className="block">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">CI 流水线模式</span>
              <select
                value={packConfig.workflowMode}
                onChange={(e) =>
                  update('workflowMode', e.target.value as GitHubPackConfig['workflowMode'])
                }
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="prebuilt_tree">本地重构设备树直编 (Action-TWRP-Builder 模式)</option>
                <option value="sprd_auto_dtgen">全自动云端解析+编译 (twrpdtgen-sprd + DHTB 剥离模式)</option>
              </select>
            </label>

            {packConfig.workflowMode === 'sprd_auto_dtgen' && (
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  可选：云端自动拉取原厂镜像直链 (留空则使用本平台已重构的设备树)
                </span>
                <input
                  type="url"
                  placeholder="https://example.com/stock_recovery.img"
                  value={packConfig.stockImageUrl}
                  onChange={(e) => update('stockImageUrl', e.target.value.trim())}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">GitHub 用户名 / 组织</span>
                <input
                  type="text"
                  value={packConfig.githubUsername}
                  onChange={(e) => update('githubUsername', e.target.value.trim())}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">仓库名称</span>
                <input
                  type="text"
                  value={packConfig.repoName}
                  onChange={(e) => update('repoName', e.target.value.trim())}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">推送分支</span>
                <input
                  type="text"
                  value={packConfig.branchName}
                  onChange={(e) => update('branchName', e.target.value.trim())}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Manifest 源码分支</span>
                <input
                  type="text"
                  value={packConfig.manifestBranch}
                  onChange={(e) => update('manifestBranch', e.target.value.trim())}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">编译目标 (mka target)</span>
                <select
                  value={packConfig.buildTarget}
                  onChange={(e) =>
                    update('buildTarget', e.target.value as GitHubPackConfig['buildTarget'])
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="recoveryimage">recoveryimage (独立 recovery)</option>
                  <option value="bootimage">bootimage (Recovery-as-Boot)</option>
                  <option value="vendorbootimage">vendorbootimage (GKI v3/v4)</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Runner 环境</span>
                <select
                  value={packConfig.runnerOs}
                  onChange={(e) =>
                    update('runnerOs', e.target.value as GitHubPackConfig['runnerOs'])
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="ubuntu-22.04">ubuntu-22.04 (推荐稳定)</option>
                  <option value="ubuntu-24.04">ubuntu-24.04</option>
                </select>
              </label>
            </div>

            <div className="space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={packConfig.includePrebuiltBinaries}
                  onChange={(e) => update('includePrebuiltBinaries', e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600 focus:ring-teal-600"
                />
                <span>打包原厂提取的 Kernel / DTB / Ramdisk 二进制到 prebuilt/</span>
              </label>

              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={packConfig.uploadActionArtifact}
                  onChange={(e) => update('uploadActionArtifact', e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600 focus:ring-teal-600"
                />
                <span>上传 Actions Artifact（保留 14 天）</span>
              </label>

              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={packConfig.autoReleaseOnPush}
                  onChange={(e) => update('autoReleaseOnPush', e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600 focus:ring-teal-600"
                />
                <span>编译完成后自动发布 GitHub Release</span>
              </label>
            </div>
          </div>

          {/* Package Summary & CLI Push Command */}
          <div className="mt-5 rounded-md border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <PackageCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                <span>打包内容 ({totalFilesCount} 个工程文件)</span>
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                {config.brand}/{config.codename}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              下载 ZIP 后解压执行下列命令，即可自动初始化仓库、推送至 GitHub 并触发 Actions 云端编译：
            </p>
            <div className="mt-2.5 flex items-center gap-2 rounded border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
              <Terminal className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <code className="flex-1 overflow-x-auto whitespace-nowrap font-mono text-[11px] text-slate-800 dark:text-slate-200">
                {quickCliCommand}
              </code>
              <button
                type="button"
                onClick={() => handleCopy('cli', quickCliCommand)}
                className="shrink-0 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {copiedId === 'cli' ? '已复制' : '复制命令'}
              </button>
            </div>
          </div>
        </section>

        {/* Workflow YAML & Push Script Preview */}
        <section className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white xl:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setActiveTab('workflow')}
                className={`rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'workflow'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                .github/workflows/build-recovery.yml
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('script')}
                className={`rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'script'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                scripts/push-to-github.sh
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleCopy(shownFile.path, shownFile.content)}
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {copiedId === shownFile.path ? (
                <>
                  <Check className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" />
                  <span>已复制</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>复制内容</span>
                </>
              )}
            </button>
          </div>

          <pre className="max-h-[540px] flex-1 overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
            {shownFile.content}
          </pre>
        </section>
      </div>
    </div>
  );
}
