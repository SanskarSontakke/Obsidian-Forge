import React from 'react';
import { Scene } from '../types';

interface ImageCardProps {
  scene: Scene;
  onRetry: (id: number) => void;
}

export const ImageCard: React.FC<ImageCardProps> = ({ scene, onRetry }) => {
  return (
    <div className="group relative border border-white/20 bg-neutral-950 overflow-hidden hover:border-white/60 transition-colors duration-300 flex flex-col h-full">
      
      {/* Header / Numbering */}
      <div className="absolute top-0 left-0 bg-black/80 backdrop-blur-sm px-3 py-1 border-r border-b border-white/20 z-10 flex gap-2 items-center">
        <span className="font-mono text-sm font-bold text-white">#{String(scene.id + 1).padStart(2, '0')}</span>
        {scene.duration && (
          <span className="text-[10px] text-white/60 bg-white/10 px-1 rounded">{scene.duration.toFixed(1)}s</span>
        )}
      </div>

      {/* Image Container */}
      <div className="aspect-square w-full relative bg-black shrink-0">
        {scene.status === 'completed' && scene.imageUrl ? (
          <img 
            src={scene.imageUrl} 
            alt={scene.description}
            className="w-full h-full object-cover transition-opacity duration-500"
          />
        ) : scene.status === 'generating' ? (
          <div className="w-full h-full flex flex-col items-center justify-center text-white/40 bg-neutral-900 animate-pulse">
            <div className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin mb-2" />
            <span className="font-mono text-xs uppercase">Rendering</span>
          </div>
        ) : scene.status === 'error' ? (
          <div className="w-full h-full flex flex-col items-center justify-center text-red-500 bg-red-950/10 p-4 text-center">
            <span className="font-mono text-xs uppercase mb-2">Generation Failed</span>
            <button 
              onClick={() => onRetry(scene.id)}
              className="text-xs border border-red-500 px-3 py-1 hover:bg-red-500 hover:text-black transition-colors"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-white/10 bg-black">
            <span className="font-mono text-xs uppercase">Pending</span>
          </div>
        )}
      </div>

      {/* Description Footer */}
      <div className="p-4 border-t border-white/10 bg-black flex-grow flex flex-col gap-3">
        {/* Narration Script */}
        {scene.narration && (
          <div className="relative pl-3 border-l-2 border-forge/50">
            <p className="text-xs text-forge font-mono italic leading-relaxed">
              "{scene.narration}"
            </p>
          </div>
        )}
        
        {/* Visual Description */}
        <p className="text-[10px] text-white/40 font-mono leading-relaxed line-clamp-3 group-hover:line-clamp-none transition-all">
          <span className="uppercase text-white/20 mr-1">Visual:</span>
          {scene.description}
        </p>
      </div>
    </div>
  );
};