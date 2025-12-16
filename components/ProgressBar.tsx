import React from 'react';

interface ProgressBarProps {
  current: number;
  total: number;
  label?: string;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({ current, total, label }) => {
  const percentage = Math.min(100, Math.max(0, (current / total) * 100));

  return (
    <div className="w-full space-y-2 font-mono">
      <div className="flex justify-between text-xs uppercase tracking-wider text-white/60">
        <span>{label || 'Forging Timeline'}</span>
        <span>{current} / {total}</span>
      </div>
      <div className="w-full h-4 border border-white/20 p-0.5">
        <div 
          className="h-full bg-white transition-all duration-500 ease-out"
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
};
