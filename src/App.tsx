import { useState } from 'react';
import { ShieldAlert, Terminal, Wrench, Cpu, HardDrive } from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState<'recovery' | 'guide' | 'rescue'>('recovery');

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans antialiased">
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-30 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-teal-600 flex items-center justify-center font-bold text-white">
            S6
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-white">Philips S6205 (UMS9230) 保守刷机控制台</h1>
            <p className="text-xs text-slate-400">零风险策略：保持 splloader 与 uboot_a 100% 原厂，仅修改 boot_a 与 vendor_boot_a</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
          纯本地 · 零网络请求
        </span>
      </header>

      <div className="border-b border-slate-800 bg-slate-900/40 px-6 flex gap-4">
        {[
          { id: 'recovery', label: '1. 镜像清单', icon: HardDrive },
          { id: 'guide', label: '2. 音量+进Rec与单刷分区', icon: Wrench },
          { id: 'rescue', label: '3. 深刷应急恢复', icon: ShieldAlert },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as 'recovery' | 'guide' | 'rescue')}
              className={`flex items-center gap-2 py-3 px-4 text-xs font-semibold border-b-2 transition-colors ${
                isActive
                  ? 'border-teal-500 text-teal-400 bg-teal-500/5'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <main className="max-w-5xl mx-auto p-6 space-y-6">
        {activeTab === 'recovery' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
              <h2 className="text-sm font-bold text-white flex items-center gap-2 mb-3">
                <Cpu className="h-4 w-4 text-teal-400" />
                Philips S6205 (UMS9230 / D268) 交付文件清单
              </h2>
              <p className="text-xs text-slate-400 mb-6 leading-relaxed">
                保持原厂 splloader 与 uboot_a 100% 不变。通过 boot_a 一阶段直检音量+ 键进入 Recovery，不依赖 /data 或 Root 环境。
              </p>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">核心启动镜像（音量+进Rec）</span>
                      <span className="text-[10px] font-mono bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded">64 MB (整分区+AVBf)</span>
                    </div>
                    <h3 className="text-sm font-bold text-white mb-1">boot_a_volup_s6205.img</h3>
                    <p className="text-xs text-slate-400 mb-4">
                      基于原厂 boot_a.bin，在 first_stage_init 移交前检测 KEY_VOLUMEUP；已补全 64MB 分区尺寸与 AVB0/AVBf 尾部避免原厂 vbmeta 校验重启。如需保留 Root，请先用 Magisk 修补本镜像再刷入。
                    </p>
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 truncate">
                    SHA-256: ee0b582a97a307b37eb0611faf5ba53dec4bbcd0c3e96c7f11376e1ece7c34ec
                  </div>
                </div>

                <div className="rounded-lg border border-teal-500/30 bg-teal-950/20 p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-teal-400">核心 Recovery（原厂微调）</span>
                      <span className="text-[10px] font-mono bg-teal-500/20 text-teal-300 px-2 py-0.5 rounded">100 MB (整分区+AVBf)</span>
                    </div>
                    <h3 className="text-sm font-bold text-white mb-1">vendor_boot_stockmod_s6205.img</h3>
                    <p className="text-xs text-slate-400 mb-4">
                      100% 保留原厂 DTB/UFS 驱动；跳过“无命令”，开启免密 Root ADB，内置 flashpart 与 fastbootd 单分区刷写，并补全 100MB AVB0/AVBf 结构。
                    </p>
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 truncate">
                    SHA-256: 956591c024bca33cdf54bbdad45d28aeb2688068207a6df47a7fedff2b737c78
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
              <h2 className="text-sm font-bold text-white flex items-center gap-2 mb-3">
                <Terminal className="h-4 w-4 text-teal-400" />
                本地一键合并还原完整镜像
              </h2>
              <div className="rounded-lg bg-slate-950 p-4 font-mono text-xs text-slate-300 border border-slate-800 space-y-2">
                <div className="text-slate-500"># Linux / macOS：</div>
                <div>chmod +x releases/restore.sh &amp;&amp; ./releases/restore.sh</div>
                <div className="text-slate-500 mt-3"># Windows：双击运行 releases\restore.bat</div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'guide' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 space-y-4 text-xs text-slate-300">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Wrench className="h-4 w-4 text-teal-400" />
                安装步骤与按键用法
              </h2>
              <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800">
                <div className="font-bold text-white mb-1">1. 刷入微调原厂 Recovery 与音量+触发 Boot（如需 Root，先用 Magisk 修补 boot_a_volup_s6205.img）</div>
                <code className="block bg-slate-900 p-2 rounded text-teal-300 font-mono">
                  adb push restored/vendor_boot_stockmod_s6205.img /sdcard/<br />
                  adb push restored/boot_a_volup_s6205.img /sdcard/<br />
                  adb shell su -c "dd if=/sdcard/vendor_boot_stockmod_s6205.img of=/dev/block/by-name/vendor_boot_a bs=4096 &amp;&amp; dd if=/sdcard/boot_a_volup_s6205.img of=/dev/block/by-name/boot_a bs=4096 &amp;&amp; sync"
                </code>
              </div>
              <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800">
                <div className="font-bold text-white mb-1">2. 可选补充：开机 10 秒内短按进 Rec（Magisk 模块）</div>
                <p className="text-slate-400 mb-2">boot_a 已支持按住音量+开机进 Rec；如还希望进入开机动画后短按也能触发，可加刷 releases/s6205_volup_recovery_module.zip。</p>
              </div>
              <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800">
                <div className="font-bold text-white mb-1">3. 按住音量+ 开机进 Recovery 并单刷任意分区</div>
                <p className="text-slate-400 mb-2">关机状态下按住 音量+ 不放并按电源键开机，保持按住音量+ 3~4 秒直到自动跳转进入 Recovery；连接电脑后执行：</p>
                <code className="block bg-slate-900 p-2 rounded text-teal-300 font-mono">
                  adb shell flashpart<br />
                  adb push new.img /tmp/<br />
                  adb shell flashpart boot_a /tmp/new.img
                </code>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'rescue' && (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 space-y-3 text-xs text-slate-300">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              深刷救砖（音量- 专属通道）
            </h2>
            <p className="text-slate-400">
              本机硬件音量- 键直连 BootROM 深刷通道。保持原厂 splloader 与 uboot_a 不动，任何 boot / vendor_boot 异常均可在关机状态按住音量- 插 USB 进入 spd_dump 恢复：
            </p>
            <code className="block bg-slate-900 p-3 rounded text-teal-300 font-mono">
              w boot_a boot_a.bin<br />
              w vendor_boot_a vendor_boot_a.bin<br />
              reset
            </code>
          </div>
        )}
      </main>
    </div>
  );
}
