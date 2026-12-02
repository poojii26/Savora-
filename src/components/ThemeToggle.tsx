import { Moon, Sun } from 'lucide-react';

interface ThemeToggleProps {
  theme: 'light' | 'dark';
  onChange: (theme: 'light' | 'dark') => void;
}

export function ThemeToggle({ theme, onChange }: ThemeToggleProps) {
  return (
    <div
      className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EAE8E1] dark:bg-[#1D1C1A] border border-[#DFDDD4] dark:border-[#2C2B27]"
      role="group"
      aria-label="Color theme"
    >
      <button
        type="button"
        onClick={() => onChange('light')}
        className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          theme === 'light'
            ? 'bg-white text-[#141412] shadow-sm'
            : 'text-[#61605A] dark:text-[#9E9C93] hover:text-[#141412] dark:hover:text-[#F3F2EC]'
        }`}
      >
        <Sun className="w-3.5 h-3.5" />
        <span>Light</span>
      </button>
      <button
        type="button"
        onClick={() => onChange('dark')}
        className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          theme === 'dark'
            ? 'bg-[#2B2A27] text-[#F3F2EC] shadow-sm'
            : 'text-[#61605A] dark:text-[#9E9C93] hover:text-[#141412] dark:hover:text-[#F3F2EC]'
        }`}
      >
        <Moon className="w-3.5 h-3.5" />
        <span>Dark</span>
      </button>
    </div>
  );
}
