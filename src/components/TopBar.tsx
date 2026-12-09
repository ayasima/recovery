import { Download } from 'lucide-react';

export type WorkbenchStage = 'inspect' | 'configure' | 'tree' | 'github';

interface TopBarProps {
  activeStage: WorkbenchStage;
  onSelectStage: (stage: WorkbenchStage) => void;
  onQuickExportZip: () => void;
}

const NAV_ITEMS: Array<{ id: WorkbenchStage; label: string }> = [
  { id: 'inspect', label: '镜像解析' },
  { id: 'configure', label: '分区重构' },
  { id: 'tree', label: '设备树预览' },
  { id: 'github', label: 'GitHub 打包' },
];

export function TopBar({ activeStage, onSelectStage, onQuickExportZip }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-slate-200 bg-white px-6 py-3.5 dark:border-slate-800 dark:bg-slate-900">
      <button
        type="button"
        onClick={() => onSelectStage('inspect')}
        className="text-left text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-600 dark:text-slate-100"
      >
        RecoveryPort Studio
      </button>

      <nav
        aria-label="主导航"
        className="hidden md:flex items-center gap-7 text-sm font-medium"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeStage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectStage(item.id)}
              className={`relative py-1 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-600 ${
                isActive
                  ? 'text-teal-700 font-semibold dark:text-teal-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-3.5 h-0.5 bg-teal-600 dark:bg-teal-400"
                />
              )}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onQuickExportZip}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>导出 GitHub 工程包</span>
        </button>
      </div>
    </header>
  );
}
