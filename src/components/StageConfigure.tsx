import { ArrowRight, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { buildDefaultFstab } from '../lib/bootImageParser';
import { VARIANT_META } from '../lib/deviceTreeGenerator';
import type {
  CpuArch,
  DeviceConfig,
  FstabEntry,
  PartitionScheme,
  RecoveryVariant,
} from '../types/recovery';

interface StageConfigureProps {
  config: DeviceConfig;
  onChange: (next: DeviceConfig) => void;
  onProceedToTree: () => void;
}

const VARIANTS: RecoveryVariant[] = ['twrp', 'orangefox', 'pbrp', 'shrp'];

const PARTITION_SCHEMES: Array<{ value: PartitionScheme; label: string }> = [
  { value: 'ab_dynamic', label: 'A/B 动态分区 (Virtual A/B · Super)' },
  { value: 'ab_legacy', label: 'A/B 传统分区 (非动态)' },
  { value: 'a_only_dynamic', label: '单槽动态分区 (A-Only · Super)' },
  { value: 'a_only_legacy', label: '单槽传统分区 (A-Only Legacy)' },
];

export function StageConfigure({
  config,
  onChange,
  onProceedToTree,
}: StageConfigureProps) {
  const updateField = <K extends keyof DeviceConfig>(key: K, value: DeviceConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const handleVariantSelect = (variant: RecoveryVariant) => {
    const meta = VARIANT_META[variant];
    onChange({
      ...config,
      variant,
      variantBranch: meta.defaultBranch,
    });
  };

  const handleResetFstab = () => {
    updateField('fstab', buildDefaultFstab(config.partitionScheme, config.platform));
  };

  const handleUpdateFstabRow = (id: string, patch: Partial<FstabEntry>) => {
    updateField(
      'fstab',
      config.fstab.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const handleAddFstabRow = () => {
    const next: FstabEntry = {
      id: `fstab-${Date.now()}`,
      mountPoint: '/cust',
      fsType: 'ext4',
      blockDevice: '/dev/block/bootdevice/by-name/cust',
      flags: 'flags=display="Cust";backup=1',
      display: 'Cust',
      backup: true,
      wipeable: false,
      slotSelect: false,
      logical: false,
    };
    updateField('fstab', [...config.fstab, next]);
  };

  const handleRemoveFstabRow = (id: string) => {
    updateField(
      'fstab',
      config.fstab.filter((row) => row.id !== id)
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            02. 硬件参数与分区表重构
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            选择目标 Recovery 分支、校正地址偏移并编辑 recovery.fstab 分区挂载规则
          </p>
        </div>
        <button
          type="button"
          onClick={onProceedToTree}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 whitespace-nowrap shrink-0"
        >
          <span>生成并预览设备树</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Recovery Variant Selector */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
          目标 Recovery 移植分支
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {VARIANTS.map((v) => {
            const meta = VARIANT_META[v];
            const active = config.variant === v;
            return (
              <button
                key={v}
                type="button"
                onClick={() => handleVariantSelect(v)}
                className={`flex flex-col items-start rounded-md border p-3.5 text-left transition-colors ${
                  active
                    ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                }`}
              >
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {meta.shortName}
                </span>
                <span className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  分支 {meta.defaultBranch} · {meta.productPrefix}_{config.codename}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Two-column Device & Kernel Offset Form */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
            机型标识与分区方案
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">品牌 (Brand)</span>
              <input
                type="text"
                value={config.brand}
                onChange={(e) => updateField('brand', e.target.value.toLowerCase())}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>

            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">设备代号 (Codename)</span>
              <input
                type="text"
                value={config.codename}
                onChange={(e) => updateField('codename', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>

            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">设备型号 (Model)</span>
              <input
                type="text"
                value={config.modelName}
                onChange={(e) => updateField('modelName', e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>

            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">SoC 平台 (Platform)</span>
              <input
                type="text"
                value={config.platform}
                onChange={(e) => updateField('platform', e.target.value.toLowerCase())}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>

            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">CPU 架构</span>
              <select
                value={config.arch}
                onChange={(e) => updateField('arch', e.target.value as CpuArch)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="arm64">arm64 (arm64-v8a)</option>
                <option value="arm">arm (armeabi-v7a)</option>
                <option value="x86_64">x86_64</option>
              </select>
            </label>

            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">维护者标识</span>
              <input
                type="text"
                value={config.maintainer}
                onChange={(e) => updateField('maintainer', e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>

            <label className="block text-xs sm:col-span-2">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">分区结构方案</span>
              <select
                value={config.partitionScheme}
                onChange={(e) => updateField('partitionScheme', e.target.value as PartitionScheme)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {PARTITION_SCHEMES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs dark:border-slate-800">
            {[
              ['isUnisocPlatform', '展锐 (UNISOC/SPRD) 专属适配'],
              ['sprdSignVbmeta', '生成 SPRD AVB / VBMeta 签名规则'],
              ['recoveryAsBoot', 'Recovery-as-Boot (无独立分区)'],
              ['usesVendorBoot', '启用 Vendor Boot GKI 模式'],
              ['supportCryptoFbe', '启用 FBE Data 解密支持'],
              ['disableVbmetaAvb', '写入 VBMeta 禁用 AVB Flags'],
              ['includePrebuiltKernel', '打包提取的 Prebuilt Kernel'],
              ['includePrebuiltDtb', '打包提取的 Prebuilt DTB'],
            ].map(([key, label]) => {
              const k = key as keyof DeviceConfig;
              return (
                <label key={key} className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={Boolean(config[k])}
                    onChange={(e) => updateField(k, e.target.checked as never)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600 focus:ring-teal-600"
                  />
                  <span>{label}</span>
                </label>
              );
            })}
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Boot Image 偏移与显示参数
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Header Version</span>
              <select
                value={config.headerVersion}
                onChange={(e) => updateField('headerVersion', Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {[0, 1, 2, 3, 4].map((v) => (
                  <option key={v} value={v}>
                    v{v}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Page Size</span>
              <select
                value={config.pageSize}
                onChange={(e) => updateField('pageSize', Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value={2048}>2048</option>
                <option value={4096}>4096</option>
              </select>
            </label>

            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">BOARD_KERNEL_BASE</span>
              <input
                type="text"
                value={config.baseAddr}
                onChange={(e) => updateField('baseAddr', e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>

            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">BOARD_KERNEL_OFFSET</span>
              <input
                type="text"
                value={config.kernelOffset}
                onChange={(e) => updateField('kernelOffset', e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>

            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">BOARD_RAMDISK_OFFSET</span>
              <input
                type="text"
                value={config.ramdiskOffset}
                onChange={(e) => updateField('ramdiskOffset', e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>

            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">BOARD_DTB_OFFSET</span>
              <input
                type="text"
                value={config.dtbOffset}
                onChange={(e) => updateField('dtbOffset', e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>

            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">TW_THEME 主题</span>
              <select
                value={config.twTheme}
                onChange={(e) => updateField('twTheme', e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="portrait_hdpi">portrait_hdpi (1080p/2K 竖屏)</option>
                <option value="portrait_mdpi">portrait_mdpi (720p 竖屏)</option>
                <option value="landscape_hdpi">landscape_hdpi (平板横屏)</option>
              </select>
            </label>

            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">屏幕分辨率</span>
              <input
                type="text"
                value={config.screenResolution}
                onChange={(e) => updateField('screenResolution', e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>

            <label className="block text-xs sm:col-span-2">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">BOARD_KERNEL_CMDLINE</span>
              <textarea
                rows={2}
                value={config.cmdline}
                onChange={(e) => updateField('cmdline', e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
          </div>
        </section>
      </div>

      {/* Interactive recovery.fstab Table Editor */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              recovery.fstab 分区挂载重构
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              自动读取自原厂镜像或按分区方案生成，支持逐行调整挂载点、文件系统及 Flags
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetFstab}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>重置默认 Fstab</span>
            </button>
            <button
              type="button"
              onClick={handleAddFstabRow}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>新增挂载行</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2 pr-3 font-medium">挂载点</th>
                <th className="py-2 px-2 font-medium">类型</th>
                <th className="py-2 px-2 font-medium">块设备路径 / 逻辑卷名</th>
                <th className="py-2 px-2 font-medium">挂载标志 (Flags)</th>
                <th className="py-2 pl-2 text-right font-medium">删除</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {config.fstab.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2 pr-3">
                    <input
                      type="text"
                      value={row.mountPoint}
                      onChange={(e) => handleUpdateFstabRow(row.id, { mountPoint: e.target.value })}
                      className="w-32 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={row.fsType}
                      onChange={(e) => handleUpdateFstabRow(row.id, { fsType: e.target.value })}
                      className="w-20 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={row.blockDevice}
                      onChange={(e) => handleUpdateFstabRow(row.id, { blockDevice: e.target.value })}
                      className="w-full min-w-[200px] rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={row.flags}
                      onChange={(e) => handleUpdateFstabRow(row.id, { flags: e.target.value })}
                      className="w-full min-w-[240px] rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </td>
                  <td className="py-2 pl-2 text-right">
                    <button
                      type="button"
                      onClick={() => handleRemoveFstabRow(row.id)}
                      aria-label={`删除 ${row.mountPoint}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
