import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger';
  isLoading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({ 
  children, 
  variant = 'primary', 
  isLoading, 
  className = '', 
  disabled,
  ...props 
}) => {
  const baseStyle = "font-mono font-bold uppercase tracking-widest px-6 py-3 transition-all duration-200 border-2 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed";
  
  const variants = {
    primary: "bg-white text-black border-white hover:bg-black hover:text-white",
    secondary: "bg-black text-white border-white/40 hover:border-white hover:bg-neutral-900",
    danger: "bg-black text-red-500 border-red-500 hover:bg-red-500 hover:text-black"
  };

  return (
    <button 
      className={`${baseStyle} ${variants[variant]} ${className}`}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <span className="flex items-center gap-2">
          <span className="block w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin"></span>
          Forging...
        </span>
      ) : children}
    </button>
  );
};
