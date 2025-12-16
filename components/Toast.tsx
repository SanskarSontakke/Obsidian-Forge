import React, { useEffect } from 'react';

interface ToastProps {
  message: string;
  type?: 'info' | 'success' | 'error';
  onClose: () => void;
}

export const Toast: React.FC<ToastProps> = ({ message, type = 'info', onClose }) => {
  useEffect(() => {
    const timer = setTimeout(onClose, 3000); // Auto-dismiss after 3 seconds
    return () => clearTimeout(timer);
  }, [onClose]);

  const styles = {
    info: 'border-white text-white bg-neutral-900',
    success: 'border-green-500 text-green-400 bg-green-950/90',
    error: 'border-red-500 text-red-400 bg-red-950/90'
  };

  return (
    <div className={`fixed bottom-8 right-8 z-[100] px-6 py-4 border-l-4 shadow-2xl animate-in slide-in-from-right duration-300 font-mono text-xs uppercase tracking-wider flex items-center gap-4 ${styles[type]}`}>
      <span className="text-lg">
        {type === 'success' && '✓'}
        {type === 'error' && '!'}
        {type === 'info' && 'i'}
      </span>
      <span>{message}</span>
      <button onClick={onClose} className="ml-4 opacity-50 hover:opacity-100">✕</button>
    </div>
  );
};