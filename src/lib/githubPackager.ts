import { zipSync } from 'fflate';
import type {
  DeviceConfig,
  GeneratedFile,
  GitHubPackConfig,
  ParsedBootImage,
} from '../types/recovery';
import { VARIANT_META } from './deviceTreeGenerator';

const textEncoder = new TextEncoder();

export function generateGitHubWorkflow(
  config: DeviceConfig,
  pack: GitHubPackConfig
): GeneratedFile {
  const meta = VARIANT_META[config.variant];
  const devicePath = `device/${config.brand}/${config.codename}`;
  const productName = `${meta.productPrefix}_${config.codename}`;
  const lunchTarget = `${productName}-${meta.lunchSuffix}`;

  let syncStep = '';
  if (config.variant === 'orangefox') {
    syncStep = `      - name: Sync OrangeFox Minimal Manifest
        run: |
          mkdir -p ~/fox_ws && cd ~/fox_ws
          git clone --depth=1 ${meta.manifestRepo} -b master fox_sync
          cd fox_sync
          ./orangefox_sync.sh --branch ${pack.manifestBranch} --path ~/fox_ws/src`;
  } else {
    syncStep = `      - name: Sync ${meta.shortName} Minimal Manifest
        run: |
          mkdir -p ~/recovery_ws && cd ~/recovery_ws
          repo init --depth=1 -u ${meta.manifestRepo} -b ${pack.manifestBranch}
          repo sync -c --no-clone-bundle --no-tags --optimized-fetch --prune -j$(nproc --all)`;
  }

  const wsRoot = config.variant === 'orangefox' ? '~/fox_ws/src' : '~/recovery_ws';
  const outputImg =
    pack.buildTarget === 'vendorbootimage'
      ? 'vendor_boot.img'
      : pack.buildTarget === 'bootimage'
      ? 'boot.img'
      : 'recovery.img';

  const sprdAutoDtgenStep =
    pack.workflowMode === 'sprd_auto_dtgen'
      ? `
      - name: Auto-Generate or Refresh SPRD Device Tree (twrpdtgen-sprd)
        env:
          STOCK_IMG_URL: \${{ github.event.inputs.stock_img_url || '${pack.stockImageUrl || ''}' }}
        run: |
          if [ -n "$STOCK_IMG_URL" ]; then
            echo "Downloading stock image from $STOCK_IMG_URL..."
            curl -L -o stock_raw.img "$STOCK_IMG_URL"
            # Strip 512-byte Spreadtrum DHTB secure header if present
            if [ "$(dd if=stock_raw.img bs=4 count=1 2>/dev/null)" = "DHTB" ]; then
              echo "Detected SPRD DHTB header, stripping first 512 bytes..."
              dd if=stock_raw.img of=stock_clean.img bs=512 skip=1
            else
              cp stock_raw.img stock_clean.img
            fi
            pip3 install --user git+https://github.com/weikaizhi4/twrpdtgen-sprd.git || pip3 install --user twrpdtgen
            python3 -m twrpdtgen stock_clean.img -o dt_generated
            mkdir -p ${wsRoot}/${devicePath}
            cp -rn dt_generated/* ${wsRoot}/${devicePath}/ || true
          fi
`
      : '';

  const dispatchUrlInput =
    pack.workflowMode === 'sprd_auto_dtgen'
      ? `      stock_img_url:
        description: 'Optional stock recovery/boot URL for twrpdtgen-sprd auto regeneration'
        required: false
        default: '${pack.stockImageUrl || ''}'
`
      : '';

  const yaml = `name: Build ${meta.shortName} Recovery (${config.codename})

on:
  workflow_dispatch:
    inputs:
${dispatchUrlInput}      clean_build:
        description: 'Run clean build (mka clean)'
        required: false
        default: 'false'
  push:
    branches:
      - ${pack.branchName}

permissions:
  contents: write

jobs:
  build_recovery:
    name: Compile ${meta.shortName} for ${config.brand}/${config.codename}
    runs-on: ${pack.runnerOs}
    timeout-minutes: 180

    steps:
      - name: Maximize Runner Disk Space
        run: |
          sudo rm -rf /usr/share/dotnet /opt/ghc /usr/local/lib/android
          sudo docker image prune -af || true
          df -h

      - name: Install Build Dependencies
        run: |
          sudo apt-get update
          sudo apt-get install -y bc bison build-essential ccache curl flex \\
            g++-multilib gcc-multilib git gnupg gperf imagemagick lib32ncurses5-dev \\
            lib32readline-dev lib32z1-dev liblz4-tool libncurses5 libncurses5-dev \\
            libsdl1.2-dev libssl-dev libxml2 libxml2-utils lzop pngcrush rsync \\
            schedtool squashfs-tools xsltproc zip zlib1g-dev python3-is-python3 \\
            python3-pip repo git-lfs cpio aria2

      - name: Checkout Device Tree Repository
        uses: actions/checkout@v4
        with:
          path: device_tree_repo

${syncStep}

      - name: Copy Device Tree & Prebuilts into Manifest Workspace
        run: |
          mkdir -p ${wsRoot}/${devicePath}
          cp -r $GITHUB_WORKSPACE/device_tree_repo/${devicePath}/* ${wsRoot}/${devicePath}/
${sprdAutoDtgenStep}
      - name: Build ${meta.shortName} (${pack.buildTarget})
        run: |
          cd ${wsRoot}
          export ALLOW_MISSING_DEPENDENCIES=true
          export USE_CCACHE=1
          source build/envsetup.sh
          lunch ${lunchTarget}
          if [ "\${{ github.event.inputs.clean_build }}" = "true" ]; then mka clean; fi
          mka ${pack.buildTarget} -j$(nproc --all)

      - name: Collect Output Artifacts
        id: collect
        run: |
          OUT_DIR="${wsRoot}/out/target/product/${config.codename}"
          mkdir -p $GITHUB_WORKSPACE/dist_release
          cp -f "$OUT_DIR/${outputImg}" "$GITHUB_WORKSPACE/dist_release/${meta.productPrefix}-${config.codename}-${outputImg}" || true
          cp -f "$OUT_DIR/vbmeta.img" "$GITHUB_WORKSPACE/dist_release/vbmeta-${config.codename}.img" 2>/dev/null || true
          ls -lh $GITHUB_WORKSPACE/dist_release/
          echo "artifact_file=${meta.productPrefix}-${config.codename}-${outputImg}" >> $GITHUB_OUTPUT
${
  pack.uploadActionArtifact
    ? `
      - name: Upload Build Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${meta.productPrefix}-${config.codename}-recovery
          path: dist_release/*
          retention-days: 14`
    : ''
}
${
  pack.autoReleaseOnPush
    ? `
      - name: Publish GitHub Release
        uses: softprops/action-gh-release@v2
        with:
          tag_name: "${meta.productPrefix}-${config.codename}-\${{ github.run_number }}"
          name: "${meta.shortName} for ${config.modelName} (${config.codename}) #\${{ github.run_number }}"
          files: dist_release/*
          body: |
            Automated ${meta.shortName} build generated by RecoveryPort Studio.
            - Device: \`${config.brand}/${config.codename}\`
            - Platform: \`${config.platform}\`
            - Target: \`${pack.buildTarget}\`
            - Boot Header: v${config.headerVersion}`
    : ''
}
`;

  return {
    path: `.github/workflows/build-recovery.yml`,
    name: 'build-recovery.yml',
    language: 'yaml',
    category: 'github_ci',
    content: yaml,
    description: 'GitHub Actions 云端自动编译工作流：拉取源码、注入设备树并打包发布镜像',
  };
}

export function generatePushScript(
  config: DeviceConfig,
  pack: GitHubPackConfig
): GeneratedFile {
  const repoUrl = `https://github.com/${pack.githubUsername}/${pack.repoName}.git`;
  const script = `#!/usr/bin/env bash
set -euo pipefail

# RecoveryPort Studio — GitHub Repository Pack & Push Script
# Unzip the downloaded archive, enter the folder, and run this script.

REPO_NAME="${pack.repoName}"
GITHUB_USER="${pack.githubUsername}"
BRANCH="${pack.branchName}"

if [ ! -d ".git" ]; then
  git init -b "$BRANCH"
fi

git add .
git commit -m "feat(${config.codename}): add ${config.variant.toUpperCase()} device tree & GitHub Actions workflow"

# Option A: Create & push automatically with GitHub CLI (recommended)
if command -v gh >/dev/null 2>&1; then
  gh repo create "$GITHUB_USER/$REPO_NAME" --public --source=. --remote=origin --push || {
    git remote set-url origin "${repoUrl}"
    git push -u origin "$BRANCH"
  }
  echo "Triggering GitHub Actions build..."
  gh workflow run build-recovery.yml --repo "$GITHUB_USER/$REPO_NAME"
else
  # Option B: Standard Git push
  git remote add origin "${repoUrl}" 2>/dev/null || git remote set-url origin "${repoUrl}"
  git push -u origin "$BRANCH"
fi

echo "Done! Visit https://github.com/$GITHUB_USER/$REPO_NAME/actions to watch the build."
`;

  return {
    path: `scripts/push-to-github.sh`,
    name: 'push-to-github.sh',
    language: 'shell',
    category: 'scripts',
    content: script,
    description: '一键初始化 Git 仓库、推送设备树到 GitHub 并触发 Actions 云端编译',
  };
}

export function createRepositoryZipBlob(
  files: GeneratedFile[],
  config: DeviceConfig,
  parsed: ParsedBootImage | null,
  includePrebuiltBinaries: boolean
): Blob {
  const zipEntries: Record<string, Uint8Array> = {};

  for (const file of files) {
    zipEntries[file.path] = textEncoder.encode(file.content);
  }

  const devicePath = `device/${config.brand}/${config.codename}`;
  if (includePrebuiltBinaries && parsed) {
    if (parsed.rawBuffers.kernel && parsed.rawBuffers.kernel.length > 0 && config.includePrebuiltKernel) {
      const kName =
        config.arch === 'arm64'
          ? parsed.kernelCompression.includes('uncompressed')
            ? 'Image'
            : 'Image.gz'
          : 'zImage';
      zipEntries[`${devicePath}/prebuilt/${kName}`] = parsed.rawBuffers.kernel;
    }
    if (parsed.rawBuffers.dtb && parsed.rawBuffers.dtb.length > 0 && config.includePrebuiltDtb) {
      zipEntries[`${devicePath}/prebuilt/dtb.img`] = parsed.rawBuffers.dtb;
    }
    if (parsed.rawBuffers.dtbo && parsed.rawBuffers.dtbo.length > 0) {
      zipEntries[`${devicePath}/prebuilt/dtbo.img`] = parsed.rawBuffers.dtbo;
    }
    if (parsed.rawBuffers.ramdisk && parsed.rawBuffers.ramdisk.length > 0) {
      zipEntries[`${devicePath}/prebuilt/stock_ramdisk.cpio.gz`] = parsed.rawBuffers.ramdisk;
    }
  }

  const zipped = zipSync(zipEntries, { level: 6 });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  return new Blob([copy.buffer], { type: 'application/zip' });
}
