import { useEffect, useMemo, useState } from 'react';
import { unzipSync } from 'fflate';
import { Sidebar, type BuiltRecoveryArtifact } from './components/Sidebar';
import { StageConfigure } from './components/StageConfigure';
import { StageGitHub } from './components/StageGitHub';
import { StageInspect } from './components/StageInspect';
import { StageTree } from './components/StageTree';
import { TopBar, type WorkbenchStage } from './components/TopBar';
import {
  deriveDeviceConfigFromParsed,
  parseBootImage,
  synthesizeSampleBootImage,
} from './lib/bootImageParser';
import { generateDeviceTreeFiles, VARIANT_META } from './lib/deviceTreeGenerator';
import {
  createRepositoryZipBlob,
  generateGitHubWorkflow,
  generatePushScript,
} from './lib/githubPackager';
import type { DeviceConfig, GitHubPackConfig, ParsedBootImage } from './types/recovery';

export default function App() {
  const [isDark, setIsDark] = useState(false);
  const [activeStage, setActiveStage] = useState<WorkbenchStage>('inspect');
  const [activePresetId, setActivePresetId] = useState<string | null>('xiaomi_marble_v2');
  const [hasWorkspaceDump, setHasWorkspaceDump] = useState(false);
  const [builtRecoveries, setBuiltRecoveries] = useState<BuiltRecoveryArtifact[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [parsed, setParsed] = useState<ParsedBootImage | null>(null);
  const [deviceConfig, setDeviceConfig] = useState<DeviceConfig>(() => {
    const sample = synthesizeSampleBootImage('xiaomi_marble_v2');
    // Temporary initial config until async SHA-256 parse settles in useEffect
    return {
      variant: 'twrp',
      variantBranch: 'twrp-12.1',
      brand: 'xiaomi',
      codename: 'marble',
      modelName: '23049PCD8G',
      platform: 'taro',
      isUnisocPlatform: false,
      arch: 'arm64',
      partitionScheme: 'ab_dynamic',
      recoveryAsBoot: false,
      usesVendorBoot: false,
      usesInitBoot: false,
      headerVersion: 2,
      pageSize: 4096,
      baseAddr: '0x10000000',
      kernelOffset: '0x00008000',
      ramdiskOffset: '0x01000000',
      secondOffset: '0x00f00000',
      tagsOffset: '0x00000100',
      dtbOffset: '0x01f00000',
      cmdline: 'console=ttyMSM0,115200n8 androidboot.hardware=qcom',
      osVersion: '14.0.0',
      securityPatch: '2025-10-05',
      screenResolution: '1080x2400',
      twTheme: 'portrait_hdpi',
      brightnessPath: '/sys/class/backlight/panel0-backlight/brightness',
      includePrebuiltKernel: sample.buffer.length > 0,
      includePrebuiltDtb: true,
      supportCryptoFbe: true,
      useAdbSideload: true,
      enableMtp: true,
      useNtfs3g: true,
      disableVbmetaAvb: true,
      sprdSignVbmeta: false,
      maintainer: 'recovery-builder',
      fstab: [],
    };
  });

  const [fileOverrides, setFileOverrides] = useState<Record<string, string>>({});
  const [packConfig, setPackConfig] = useState<GitHubPackConfig>({
    githubUsername: 'android-builder',
    repoName: 'twrp_device_xiaomi_marble',
    branchName: 'main',
    manifestBranch: 'twrp-12.1',
    workflowMode: 'prebuilt_tree',
    stockImageUrl: '',
    buildTarget: 'recoveryimage',
    includePrebuiltBinaries: true,
    autoReleaseOnPush: true,
    uploadActionArtifact: true,
    runnerOs: 'ubuntu-22.04',
    tgNotifyEnabled: false,
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  const applyParsedImage = (result: ParsedBootImage) => {
    setParsed(result);
    const derived = deriveDeviceConfigFromParsed(result);
    setDeviceConfig(derived);
    setFileOverrides({});
    const meta = VARIANT_META[derived.variant];
    setPackConfig((prev) => ({
      ...prev,
      repoName: `${meta.productPrefix}_device_${derived.brand}_${derived.codename}`,
      manifestBranch: derived.variantBranch,
      workflowMode: derived.isUnisocPlatform ? 'sprd_auto_dtgen' : 'prebuilt_tree',
      buildTarget: derived.usesVendorBoot
        ? 'vendorbootimage'
        : derived.recoveryAsBoot
        ? 'bootimage'
        : 'recoveryimage',
    }));
  };

  const handleLoadPreset = async (presetId: string) => {
    setIsParsing(true);
    setActivePresetId(presetId);
    try {
      const { buffer, fileName } = synthesizeSampleBootImage(presetId);
      const result = await parseBootImage(buffer, fileName);
      applyParsedImage(result);
    } finally {
      setIsParsing(false);
    }
  };

  const extractImageBytesIfZip = (
    rawBytes: Uint8Array,
    originalName: string
  ): { bytes: Uint8Array; name: string } => {
    if (originalName.toLowerCase().endsWith('.zip') || (rawBytes[0] === 0x50 && rawBytes[1] === 0x4b)) {
      const entries = unzipSync(rawBytes);
      const targetName =
        Object.keys(entries).find((k) => /\.(img|bin)$/i.test(k) && !k.startsWith('__MACOSX')) ||
        Object.keys(entries)[0];
      if (targetName && entries[targetName]) {
        return { bytes: entries[targetName], name: targetName };
      }
    }
    return { bytes: rawBytes, name: originalName };
  };

  const handleLoadWorkspaceDump = async () => {
    setIsParsing(true);
    setActivePresetId('workspace_vendor_boot');
    try {
      const res = await fetch('/vendor_boot_a.zip');
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || ct.includes('text/html')) throw new Error('Workspace dump not found');
      const arrayBuf = await res.arrayBuffer();
      const raw = new Uint8Array(arrayBuf);
      if (raw[0] !== 0x50 || raw[1] !== 0x4b) throw new Error('Invalid zip');
      const { bytes, name } = extractImageBytesIfZip(raw, 'vendor_boot_a.zip');
      const result = await parseBootImage(bytes, name);
      applyParsedImage(result);
    } finally {
      setIsParsing(false);
    }
  };

  const handleUploadFile = async (file: File) => {
    setIsParsing(true);
    setActivePresetId(null);
    try {
      const arrayBuf = await file.arrayBuffer();
      const { bytes, name } = extractImageBytesIfZip(new Uint8Array(arrayBuf), file.name);
      const result = await parseBootImage(bytes, name);
      applyParsedImage(result);
      setActiveStage('inspect');
    } finally {
      setIsParsing(false);
    }
  };

  useEffect(() => {
    const init = async () => {
      const candidates = [
        { id: 'twrp', label: 'TWRP 3.7.1_12 (推荐稳定)', fileName: 'vendor_boot_twrp_s6205.img' },
        { id: 'fox', label: 'OrangeFox (扩展功能)', fileName: 'vendor_boot_fox_s6205.img' },
      ];
      void Promise.all(
        candidates.map(async (item) => {
          try {
            const res = await fetch(`/${item.fileName}`, { method: 'HEAD' });
            const ct = res.headers.get('content-type') || '';
            const len = Number(res.headers.get('content-length') || '0');
            if (res.ok && !ct.includes('text/html') && len > 1024 * 1024) {
              return { ...item, sizeBytes: len, href: `/${item.fileName}` };
            }
          } catch {
            // ignore
          }
          return null;
        })
      ).then((found) => {
        setBuiltRecoveries(
          found.filter((x): x is BuiltRecoveryArtifact => x !== null)
        );
      });

      try {
        const head = await fetch('/vendor_boot_a.zip', { method: 'HEAD' });
        const ct = head.headers.get('content-type') || '';
        if (head.ok && !ct.includes('text/html')) {
          setHasWorkspaceDump(true);
          await handleLoadWorkspaceDump();
          return;
        }
      } catch {
        // Ignore if not present
      }
      await handleLoadPreset('unisoc_sprd_ums9230');
    };
    void init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDeviceConfigChange = (next: DeviceConfig) => {
    setDeviceConfig(next);
    const meta = VARIANT_META[next.variant];
    setPackConfig((prev) => ({
      ...prev,
      repoName: `${meta.productPrefix}_device_${next.brand}_${next.codename}`,
      manifestBranch: next.variantBranch,
      buildTarget: next.usesVendorBoot
        ? 'vendorbootimage'
        : next.recoveryAsBoot
        ? 'bootimage'
        : 'recoveryimage',
    }));
  };

  const deviceTreeFiles = useMemo(
    () => generateDeviceTreeFiles(deviceConfig, parsed),
    [deviceConfig, parsed]
  );

  const workflowFile = useMemo(
    () => generateGitHubWorkflow(deviceConfig, packConfig),
    [deviceConfig, packConfig]
  );

  const pushScriptFile = useMemo(
    () => generatePushScript(deviceConfig, packConfig),
    [deviceConfig, packConfig]
  );

  const allBundleFiles = useMemo(() => {
    return [...deviceTreeFiles, workflowFile, pushScriptFile].map((f) => ({
      ...f,
      content: fileOverrides[f.path] ?? f.content,
    }));
  }, [deviceTreeFiles, workflowFile, pushScriptFile, fileOverrides]);

  const handleExportZip = () => {
    const blob = createRepositoryZipBlob(
      allBundleFiles,
      deviceConfig,
      parsed,
      packConfig.includePrebuiltBinaries
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${deviceConfig.codename}-${deviceConfig.variant}-github-tree.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <TopBar
        activeStage={activeStage}
        onSelectStage={setActiveStage}
        onQuickExportZip={handleExportZip}
      />

      {/* Mobile Stage Switcher */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 md:hidden dark:border-slate-800 dark:bg-slate-900">
        {(
          [
            ['inspect', '1. 镜像解析'],
            ['configure', '2. 分区重构'],
            ['tree', '3. 设备树'],
            ['github', '4. GitHub 打包'],
          ] as Array<[WorkbenchStage, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveStage(id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              activeStage === id
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mx-auto flex max-w-[1440px] flex-col lg:flex-row">
        <Sidebar
          activeStage={activeStage}
          onSelectStage={setActiveStage}
          parsed={parsed}
          activePresetId={activePresetId}
          hasWorkspaceDump={hasWorkspaceDump}
          builtRecoveries={builtRecoveries}
          isParsing={isParsing}
          onUploadFile={handleUploadFile}
          onLoadPreset={handleLoadPreset}
          onLoadWorkspaceDump={() => void handleLoadWorkspaceDump()}
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
        />

        <main className="min-w-0 flex-1 p-5 sm:p-7">
          {activeStage === 'inspect' && (
            <StageInspect
              parsed={parsed}
              onProceedToConfigure={() => setActiveStage('configure')}
            />
          )}

          {activeStage === 'configure' && (
            <StageConfigure
              config={deviceConfig}
              onChange={handleDeviceConfigChange}
              onProceedToTree={() => setActiveStage('tree')}
            />
          )}

          {activeStage === 'tree' && (
            <StageTree
              files={deviceTreeFiles}
              overrides={fileOverrides}
              onUpdateOverride={(path, content) =>
                setFileOverrides((prev) => ({ ...prev, [path]: content }))
              }
              onResetOverride={(path) =>
                setFileOverrides((prev) => {
                  const next = { ...prev };
                  delete next[path];
                  return next;
                })
              }
              config={deviceConfig}
              parsed={parsed}
              onProceedToGitHub={() => setActiveStage('github')}
            />
          )}

          {activeStage === 'github' && (
            <StageGitHub
              config={deviceConfig}
              packConfig={packConfig}
              onChangePackConfig={setPackConfig}
              workflowFile={workflowFile}
              pushScriptFile={pushScriptFile}
              totalFilesCount={allBundleFiles.length}
              onExportZip={handleExportZip}
            />
          )}
        </main>
      </div>
    </div>
  );
}
