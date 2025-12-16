import React from 'react';
import { ProgressBar } from './ProgressBar';
import { SceneCount, GenerationStatus } from '../types';

interface GenerationOverlayProps {
  isVisible: boolean;
  status: GenerationStatus;
  completed: number;
  total: number;
  onAbort?: () => void;
}

export const GenerationOverlay: React.FC<GenerationOverlayProps> = ({ 
  isVisible, 
  status, 
  completed, 
  total,
  onAbort 
}) => {
  if (!isVisible) return null;

  const getStatusInfo = () => {
    switch(status) {
      case GenerationStatus.PLANNING:
        return { title: 'Directing Scene', subtitle: 'Writing script and planning visual shots...' };
      case GenerationStatus.GENERATING:
        return { title: 'Forging Visuals', subtitle: 'Synthesizing visual assets from data streams...' };
      case GenerationStatus.NARRATING:
        return { title: 'Recording Voiceover', subtitle: 'AI Narrator is generating speech audio...' };
      default:
        return { title: 'Processing', subtitle: 'Please wait...' };
    }
  };

  const { title, subtitle } = getStatusInfo();

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/95 backdrop-blur-md p-8 animate-in fade-in duration-300">
      <div className="w-full max-w-2xl space-y-12">
        
        {/* Header Animation */}
        <div className="text-center space-y-4">
          <div className="inline-block w-16 h-16 border-4 border-white border-t-transparent rounded-full animate-spin mb-4" />
          <h2 className="text-4xl font-bold tracking-[0.2em] uppercase animate-pulse">
            {title}
          </h2>
          <p className="text-white/60 font-mono text-sm tracking-wider">
            {subtitle}
          </p>
        </div>

        {/* Progress Bar */}
        <div className="w-full">
          <ProgressBar 
            current={completed} 
            total={total} 
            label={status} 
          />
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-3 gap-4 font-mono text-xs uppercase tracking-widest text-center">
          <div className="p-4 border border-white/10 bg-white/5">
            <div className="text-white/40 mb-1">Status</div>
            <div className="text-white">{status}</div>
          </div>
          <div className="p-4 border border-white/10 bg-white/5">
            <div className="text-white/40 mb-1">Target</div>
            <div className="text-white">{total}</div>
          </div>
          <div className="p-4 border border-white/10 bg-white/5">
            <div className="text-white/40 mb-1">Pending</div>
            <div className="text-white">{Math.max(0, total - completed)}</div>
          </div>
        </div>

        {/* Abort Button (Optional) */}
        {onAbort && (
          <div className="text-center">
            <button 
              onClick={onAbort}
              className="text-red-500 hover:text-red-400 text-xs font-mono uppercase tracking-widest border-b border-transparent hover:border-red-500 transition-all"
            >
              Abort Process
            </button>
          </div>
        )}
      </div>
    </div>
  );
};