import type {
  DeviceConfig,
  FstabEntry,
  GeneratedFile,
  ParsedBootImage,
  RecoveryVariant,
} from '../types/recovery';

export const VARIANT_META: Record<
  RecoveryVariant,
  {
    label: string;
    shortName: string;
    productPrefix: string;
    manifestRepo: string;
    defaultBranch: string;
    lunchSuffix: string;
  }
> = {
  twrp: {
    label: 'TWRP (Team Win Recovery Project)',
    shortName: 'TWRP',
    productPrefix: 'twrp',
    manifestRepo: 'https://github.com/minimal-manifest-twrp/platform_manifest_twrp_aosp.git',
    defaultBranch: 'twrp-12.1',
    lunchSuffix: 'eng',
  },
  orangefox: {
    label: 'OrangeFox Recovery',
    shortName: 'OrangeFox',
    productPrefix: 'twrp',
    manifestRepo: 'https://gitlab.com/OrangeFox/sync.git',
    defaultBranch: 'fox_12.1',
    lunchSuffix: 'eng',
  },
  pbrp: {
    label: 'PitchBlack Recovery (PBRP)',
    shortName: 'PitchBlack',
    productPrefix: 'pb',
    manifestRepo: 'https://github.com/PitchBlackRecoveryProject/manifest_pb.git',
    defaultBranch: 'android-12.1',
    lunchSuffix: 'eng',
  },
  shrp: {
    label: 'SHRP (SkyHawk Recovery)',
    shortName: 'SHRP',
    productPrefix: 'twrp',
    manifestRepo: 'https://github.com/SHRP/platform_manifest_twrp_aosp.git',
    defaultBranch: 'android-12.1',
    lunchSuffix: 'eng',
  },
};

export function renderFstabText(fstab: FstabEntry[]): string {
  const header = [
    '# Android fstab file — Reconstructed by RecoveryPort Studio',
    '# <mount_point>  <fstype>  <device>  <flags>',
    '',
  ];
  const lines = fstab.map((row) => {
    const mp = row.mountPoint.padEnd(18, ' ');
    const fs = row.fsType.padEnd(8, ' ');
    const dev = row.blockDevice.padEnd(42, ' ');
    return `${mp} ${fs} ${dev} ${row.flags}`.trimEnd();
  });
  return [...header, ...lines, ''].join('\n');
}

export function generateDeviceTreeFiles(
  config: DeviceConfig,
  parsed: ParsedBootImage | null
): GeneratedFile[] {
  const meta = VARIANT_META[config.variant];
  const devicePath = `device/${config.brand}/${config.codename}`;
  const productName = `${meta.productPrefix}_${config.codename}`;
  const isAb = config.partitionScheme === 'ab_dynamic' || config.partitionScheme === 'ab_legacy';
  const isDynamic = config.partitionScheme === 'ab_dynamic' || config.partitionScheme === 'a_only_dynamic';
  const archDir = config.arch === 'arm64' ? 'arm64' : config.arch === 'arm' ? 'arm' : 'x86_64';

  const androidMk = `#
# Copyright (C) 2026 The Android Open Source Project
#
# SPDX-License-Identifier: Apache-2.0
#

LOCAL_PATH := $(call my-dir)

ifeq ($(TARGET_DEVICE),${config.codename})
include $(call all-subdir-makefiles,$(LOCAL_PATH))
endif
`;

  const androidProductsMk = `#
# Copyright (C) 2026 The Android Open Source Project
#
# SPDX-License-Identifier: Apache-2.0
#

PRODUCT_MAKEFILES := \\
    $(LOCAL_DIR)/${productName}.mk

COMMON_LUNCH_CHOICES := \\
    ${productName}-${meta.lunchSuffix}
`;

  const archBlock =
    config.arch === 'arm64'
      ? `TARGET_ARCH := arm64
TARGET_ARCH_VARIANT := armv8-a
TARGET_CPU_ABI := arm64-v8a
TARGET_CPU_ABI2 :=
TARGET_CPU_VARIANT := generic
TARGET_CPU_VARIANT_RUNTIME := kryo300

TARGET_2ND_ARCH := arm
TARGET_2ND_ARCH_VARIANT := armv7-a-neon
TARGET_2ND_CPU_ABI := armeabi-v7a
TARGET_2ND_CPU_ABI2 := armeabi
TARGET_2ND_CPU_VARIANT := generic
TARGET_2ND_CPU_VARIANT_RUNTIME := cortex-a75`
      : `TARGET_ARCH := arm
TARGET_ARCH_VARIANT := armv7-a-neon
TARGET_CPU_ABI := armeabi-v7a
TARGET_CPU_ABI2 := armeabi
TARGET_CPU_VARIANT := generic`;

  const kernelImageName =
    config.arch === 'arm64'
      ? parsed?.kernelCompression.includes('uncompressed')
        ? 'Image'
        : 'Image.gz'
      : 'zImage';

  const mkbootimgArgs: string[] = [
    `--header_version $(BOARD_BOOTIMG_HEADER_VERSION)`,
    `--pagesize $(BOARD_KERNEL_PAGESIZE)`,
    `--base $(BOARD_KERNEL_BASE)`,
    `--kernel_offset $(BOARD_KERNEL_OFFSET)`,
    `--ramdisk_offset $(BOARD_RAMDISK_OFFSET)`,
    `--tags_offset $(BOARD_TAGS_OFFSET)`,
  ];
  if (config.includePrebuiltDtb) {
    mkbootimgArgs.push(`--dtb $(TARGET_PREBUILT_DTB)`);
    mkbootimgArgs.push(`--dtb_offset $(BOARD_DTB_OFFSET)`);
  }

  const variantSpecificFlags =
    config.variant === 'orangefox'
      ? `
# OrangeFox Specific Flags
FOX_AB_DEVICE := ${isAb ? '1' : '0'}
OF_USE_MAGISKBOOT := 1
OF_USE_MAGISKBOOT_FOR_ALL_PATCHES := 1
OF_DONT_PATCH_ENCRYPTED_DEVICE := 1
OF_NO_TREBLE_COMPATIBILITY_CHECK := 1
OF_MAINTAINER := "${config.maintainer}"
OF_SCREEN_H := ${config.screenResolution.split('x')[1] || '2400'}
OF_STATUS_H := 100
OF_STATUS_INDENT_LEFT := 48
OF_STATUS_INDENT_RIGHT := 48
OF_ALLOW_DISABLE_NAVBAR := 0
`
      : config.variant === 'pbrp'
      ? `
# PitchBlack Specific Flags
PB_MAINTAINER := "${config.maintainer}"
PB_BUILD_TYPE := OFFICIAL
`
      : config.variant === 'shrp'
      ? `
# SHRP Specific Flags
SHRP_MAINTAINER := "${config.maintainer}"
SHRP_DEVICE_CODE := ${config.codename}
`
      : '';

  const boardConfigMk = `#
# Copyright (C) 2026 The Android Open Source Project
#
# SPDX-License-Identifier: Apache-2.0
#

DEVICE_PATH := ${devicePath}

# Architecture
${archBlock}

# Bootloader & Platform
TARGET_BOOTLOADER_BOARD_NAME := ${config.codename}
TARGET_NO_BOOTLOADER := true
TARGET_BOARD_PLATFORM := ${config.platform}
TARGET_USES_UEFI := true

# Kernel & Boot Image Offsets
BOARD_BOOTIMG_HEADER_VERSION := ${config.headerVersion}
BOARD_KERNEL_CMDLINE := ${config.cmdline}
BOARD_KERNEL_BASE := ${config.baseAddr}
BOARD_KERNEL_PAGESIZE := ${config.pageSize}
BOARD_KERNEL_OFFSET := ${config.kernelOffset}
BOARD_RAMDISK_OFFSET := ${config.ramdiskOffset}
BOARD_SECOND_OFFSET := ${config.secondOffset}
BOARD_TAGS_OFFSET := ${config.tagsOffset}
BOARD_DTB_OFFSET := ${config.dtbOffset}
BOARD_KERNEL_IMAGE_NAME := ${kernelImageName}
${
  config.includePrebuiltKernel
    ? `TARGET_PREBUILT_KERNEL := $(DEVICE_PATH)/prebuilt/${kernelImageName}`
    : '# TARGET_PREBUILT_KERNEL := $(DEVICE_PATH)/prebuilt/Image.gz'
}
${
  config.includePrebuiltDtb
    ? `TARGET_PREBUILT_DTB := $(DEVICE_PATH)/prebuilt/dtb.img
BOARD_INCLUDE_DTB_IN_BOOTIMG := true`
    : '# BOARD_INCLUDE_DTB_IN_BOOTIMG := true'
}
BOARD_MKBOOTIMG_ARGS += ${mkbootimgArgs.join(' \\\n    ')}

# Partition & Filesystem
BOARD_FLASH_BLOCK_SIZE := ${config.pageSize * 64}
BOARD_BOOTIMAGE_PARTITION_SIZE := 100663296
${
  config.usesVendorBoot
    ? `BOARD_VENDOR_BOOTIMAGE_PARTITION_SIZE := 100663296
BOARD_USES_GENERIC_KERNEL_IMAGE := true`
    : `BOARD_RECOVERYIMAGE_PARTITION_SIZE := 100663296`
}
TARGET_USERIMAGES_USE_EXT4 := true
TARGET_USERIMAGES_USE_F2FS := true
${
  isAb
    ? `AB_OTA_UPDATER := true
AB_OTA_PARTITIONS += boot system vendor product ${config.usesVendorBoot ? 'vendor_boot ' : ''}dtbo vbmeta`
    : ''
}
${
  isDynamic
    ? config.isUnisocPlatform
      ? `BOARD_SUPER_PARTITION_SIZE := 4294967296
BOARD_SUPER_PARTITION_GROUPS := sprd_dynamic_partitions
BOARD_SPRD_DYNAMIC_PARTITIONS_PARTITION_LIST := system vendor product system_ext
BOARD_SPRD_DYNAMIC_PARTITIONS_SIZE := 4290772992`
      : `BOARD_SUPER_PARTITION_SIZE := 9126805504
BOARD_SUPER_PARTITION_GROUPS := qti_dynamic_partitions
BOARD_QTI_DYNAMIC_PARTITIONS_PARTITION_LIST := system vendor product odm system_ext
BOARD_QTI_DYNAMIC_PARTITIONS_SIZE := 9122611200`
    : ''
}

# Recovery Configuration
${config.recoveryAsBoot ? 'BOARD_USES_RECOVERY_AS_BOOT := true' : '# BOARD_USES_RECOVERY_AS_BOOT := false'}
${config.usesVendorBoot ? 'BOARD_MOVE_RECOVERY_RESOURCES_TO_VENDOR_BOOT := true' : ''}
TARGET_RECOVERY_PIXEL_FORMAT := RGBX_8888
TARGET_RECOVERY_FSTAB := $(DEVICE_PATH)/recovery/root/system/etc/recovery.fstab
${
  config.isUnisocPlatform
    ? `# UNISOC / Spreadtrum (SPRD) Platform Specifics
BOARD_USES_SPRD_HARDWARE := true
TARGET_RECOVERY_DEVICE_MODULES += libandroidicu
${
  config.sprdSignVbmeta
    ? `BOARD_AVB_ENABLE := true
BOARD_AVB_MAKE_VBMETA_IMAGE_ARGS += --flags 3
BOARD_AVB_ALGORITHM := SHA256_RSA4096
BOARD_AVB_KEY_PATH := external/avb/test/data/testkey_rsa4096.pem`
    : 'BOARD_AVB_ENABLE := false'
}`
    : config.disableVbmetaAvb
    ? `BOARD_AVB_ENABLE := true
BOARD_AVB_MAKE_VBMETA_IMAGE_ARGS += --flags 3`
    : 'BOARD_AVB_ENABLE := false'
}

# TWRP / Recovery Flags
TW_THEME := ${config.twTheme}
TW_EXTRA_LANGUAGES := true
TW_DEFAULT_LANGUAGE := zh_CN
TW_INPUT_BLACKLIST := "hbtp_vm"
TW_BRIGHTNESS_PATH := "${config.brightnessPath}"
TW_MAX_BRIGHTNESS := 4095
TW_DEFAULT_BRIGHTNESS := 1200
TW_USE_TOOLBOX := true
TW_INCLUDE_RESETPROP := true
TW_INCLUDE_REPACKTOOLS := true
${config.useNtfs3g ? 'TW_INCLUDE_NTFS_3G := true' : ''}
${config.enableMtp ? 'TW_HAS_MTP := true' : 'TW_EXCLUDE_MTP := true'}
${
  config.supportCryptoFbe
    ? `TW_INCLUDE_CRYPTO := true
TW_INCLUDE_CRYPTO_FBE := true
TW_INCLUDE_FBE_METADATA_DECRYPT := true
PLATFORM_VERSION := ${config.osVersion}
PLATFORM_SECURITY_PATCH := ${config.securityPatch}
VENDOR_SECURITY_PATCH := ${config.securityPatch}
TW_LOAD_VENDOR_MODULES := "adsp_loader_dlkm.ko q6_notifier_dlkm.ko"`
    : 'TW_INCLUDE_CRYPTO := false'
}
${variantSpecificFlags}
`;

  const deviceMk = `#
# Copyright (C) 2026 The Android Open Source Project
#
# SPDX-License-Identifier: Apache-2.0
#

LOCAL_PATH := ${devicePath}

# Shipping API & Dynamic Partitions
PRODUCT_SHIPPING_API_LEVEL := 33
${isDynamic ? 'PRODUCT_USE_DYNAMIC_PARTITIONS := true' : ''}
${
  isAb
    ? `
# A/B OTA Update Support
AB_OTA_POSTINSTALL_CONFIG += \\
    RUN_POSTINSTALL_system=true \\
    POSTINSTALL_PATH_system=system/bin/otapreopt_script \\
    FILESYSTEM_TYPE_system=ext4 \\
    POSTINSTALL_OPTIONAL_system=true

PRODUCT_PACKAGES += \\
    otapreopt_script \\
    update_engine \\
    update_engine_sideload \\
    update_verifier \\
    android.hardware.boot@1.2-impl-qti \\
    android.hardware.boot@1.2-impl-qti.recovery \\
    android.hardware.boot@1.2-service
`
    : ''
}

# Fastbootd & Recovery Utilities
PRODUCT_PACKAGES += \\
    fastbootd${
      config.isUnisocPlatform
        ? ''
        : ` \\
    qcom_decrypt \\
    qcom_decrypt_fbe`
    }

# Copy Recovery Fstab & Init Scripts
PRODUCT_COPY_FILES += \\
    $(LOCAL_PATH)/recovery/root/system/etc/recovery.fstab:$(TARGET_COPY_OUT_RECOVERY)/root/system/etc/recovery.fstab${
      config.isUnisocPlatform
        ? ` \\
    $(LOCAL_PATH)/recovery/root/init.recovery.${config.platform}.rc:$(TARGET_COPY_OUT_RECOVERY)/root/init.recovery.${config.platform}.rc`
        : ''
    }
`;

  const productMk = `#
# Copyright (C) 2026 The Android Open Source Project
#
# SPDX-License-Identifier: Apache-2.0
#

# Inherit from common AOSP configuration
$(call inherit-product, $(SRC_TARGET_DIR)/product/core_64_bit.mk)
$(call inherit-product, $(SRC_TARGET_DIR)/product/aosp_base.mk)

# Inherit from ${config.codename} device configuration
$(call inherit-product, ${devicePath}/device.mk)

# Inherit TWRP / Recovery configuration
$(call inherit-product, vendor/twrp/config/common.mk)

# Device Identifiers
PRODUCT_DEVICE := ${config.codename}
PRODUCT_NAME := ${productName}
PRODUCT_BRAND := ${config.brand}
PRODUCT_MODEL := ${config.modelName}
PRODUCT_MANUFACTURER := ${config.brand}
PRODUCT_PLATFORM := ${config.platform}
`;

  const vendorsetupSh = `#!/usr/bin/env bash
# Auto-generated by RecoveryPort Studio

add_lunch_combo ${productName}-${meta.lunchSuffix}
`;

  const fstabContent = renderFstabText(config.fstab);

  const readmeMd = `# ${meta.shortName} Device Tree for ${config.brand.toUpperCase()} ${config.modelName} (\`${config.codename}\`)

Generated by **RecoveryPort Studio** (${archDir} · Header v${config.headerVersion} · Platform \`${config.platform}\`).

## Device Specifications

| Parameter | Value |
| --- | --- |
| Brand / Codename | \`${config.brand}\` / \`${config.codename}\` |
| Model | ${config.modelName} |
| SoC Platform | \`${config.platform}\` (${config.arch}) |
| Partition Scheme | \`${config.partitionScheme}\` |
| Boot Header Version | v${config.headerVersion} (Page size: ${config.pageSize}) |
| Android OS / Patch | ${config.osVersion} / ${config.securityPatch} |
| Recovery Variant | ${meta.label} (\`${config.variantBranch}\`) |

## Build Instructions

1. Push this repository to GitHub (includes \`.github/workflows/build-recovery.yml\`).
2. Open **Actions → Build Custom Recovery** and click **Run workflow**.
3. Download the compiled recovery image from Workflow Artifacts or GitHub Releases.

\`\`\`bash
# Manual local build
export ALLOW_MISSING_DEPENDENCIES=true
. build/envsetup.sh
lunch ${productName}-${meta.lunchSuffix}
mka ${config.usesVendorBoot ? 'vendorbootimage' : config.recoveryAsBoot ? 'bootimage' : 'recoveryimage'}
\`\`\`
`;

  return [
    {
      path: `${devicePath}/BoardConfig.mk`,
      name: 'BoardConfig.mk',
      language: 'makefile',
      category: 'device_tree',
      content: boardConfigMk,
      description: '核心板级配置：内核基址偏移、分区大小、DTB、FBE 解密与 Recovery 功能宏定义',
    },
    {
      path: `${devicePath}/device.mk`,
      name: 'device.mk',
      language: 'makefile',
      category: 'device_tree',
      content: deviceMk,
      description: '设备包配置：动态分区、A/B Boot HAL、Fastbootd 与文件系统拷贝规则',
    },
    {
      path: `${devicePath}/${productName}.mk`,
      name: `${productName}.mk`,
      language: 'makefile',
      category: 'device_tree',
      content: productMk,
      description: '产品定义文件：继承通用 Recovery 配置并声明设备品牌与代号',
    },
    {
      path: `${devicePath}/recovery/root/system/etc/recovery.fstab`,
      name: 'recovery.fstab',
      language: 'fstab',
      category: 'device_tree',
      content: fstabContent,
      description: 'Recovery 分区挂载表：定义 System/Vendor/Boot/Data/OTG 挂载路径与加密标志',
    },
    {
      path: `${devicePath}/AndroidProducts.mk`,
      name: 'AndroidProducts.mk',
      language: 'makefile',
      category: 'device_tree',
      content: androidProductsMk,
      description: 'Lunch 编译目标声明文件',
    },
    {
      path: `${devicePath}/Android.mk`,
      name: 'Android.mk',
      language: 'makefile',
      category: 'device_tree',
      content: androidMk,
      description: 'Android 构建系统子目录入口',
    },
    {
      path: `${devicePath}/vendorsetup.sh`,
      name: 'vendorsetup.sh',
      language: 'shell',
      category: 'device_tree',
      content: vendorsetupSh,
      description: '旧版构建环境 Lunch 注册脚本',
    },
    ...(config.isUnisocPlatform
      ? [
          {
            path: `${devicePath}/recovery/root/init.recovery.${config.platform}.rc`,
            name: `init.recovery.${config.platform}.rc`,
            language: 'shell' as const,
            category: 'device_tree' as const,
            content: `# UNISOC / Spreadtrum Recovery Init Script
on init
    setprop sys.usb.configfs 1
    setprop sys.usb.controller musb-hdrc.0.auto

on fs
    wait /dev/block/platform/soc/soc:ap-ahb
    symlink /dev/block/platform/soc/soc:ap-ahb /dev/block/bootdevice
`,
            description: '展锐平台 USB ConfigFS 与 /dev/block/bootdevice 软链接初始化脚本',
          },
        ]
      : []),
    {
      path: `README.md`,
      name: 'README.md',
      language: 'markdown',
      category: 'device_tree',
      content: readmeMd,
      description: '设备参数摘要与本地/云端编译指南',
    },
  ];
}
