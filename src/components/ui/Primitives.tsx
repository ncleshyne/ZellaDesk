import React from 'react';
import { cn } from '../../lib/utils';

export function SurfaceCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'bg-[#FFFDF9] border border-[#1E1B18]/15 rounded-2xl',
        className
      )}
    >
      {children}
    </div>
  );
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...props
}: ButtonProps) {
  const variants = {
    primary:
      'bg-[#EAE090] hover:bg-[#E1D476] text-[#1E1B18] border border-[#1E1B18] font-semibold',
    secondary:
      'bg-[#FFFDF9] hover:bg-[#F5E9EC] text-[#1E1B18] border border-[#1E1B18]/20',
    ghost:
      'bg-transparent hover:bg-[#1E1B18]/6 text-[#544D4A] hover:text-[#1E1B18] border border-transparent',
    danger:
      'bg-[#FCE0D8] hover:bg-[#F9CEC2] text-[#A8382F] border border-[#E89B8D]',
  };

  const sizes = {
    sm: 'px-3.5 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
  };

  return (
    <button
      className={cn(
        'font-display inline-flex items-center justify-center gap-2 font-medium tracking-wide rounded-xl transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E1B18]',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function SelectInput({
  value,
  onChange,
  options,
  ariaLabel,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        'font-display bg-[#FFFDF9] border border-[#1E1B18]/20 text-[#1E1B18] text-xs font-medium tracking-wide rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#1E1B18] cursor-pointer hover:border-[#1E1B18]/40 transition-colors',
        className
      )}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} className="bg-[#FFFDF9] text-[#1E1B18]">
          {o.label}
        </option>
      ))}
    </select>
  );
}
