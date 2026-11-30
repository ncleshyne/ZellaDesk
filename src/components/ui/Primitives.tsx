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
        'bg-[#FCF9FD] border border-[#241E2B]/14 rounded-2xl',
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
      'bg-[#FAF0D5] hover:bg-[#F3E3B6] text-[#241E2B] border border-[#241E2B] font-semibold',
    secondary:
      'bg-[#FCF9FD] hover:bg-[#F6E7EC] text-[#241E2B] border border-[#241E2B]/20',
    ghost:
      'bg-transparent hover:bg-[#241E2B]/6 text-[#564E63] hover:text-[#241E2B] border border-transparent',
    danger:
      'bg-[#FDDEE4] hover:bg-[#F2C7D8] text-[#A93B4E] border border-[#DFADB6]',
  };

  const sizes = {
    sm: 'px-3.5 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
  };

  return (
    <button
      className={cn(
        'font-display inline-flex items-center justify-center gap-2 font-medium tracking-wide rounded-xl transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#241E2B]',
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
        'font-display bg-[#FCF9FD] border border-[#241E2B]/20 text-[#241E2B] text-xs font-medium tracking-wide rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#241E2B] cursor-pointer hover:border-[#241E2B]/40 transition-colors',
        className
      )}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} className="bg-[#FCF9FD] text-[#241E2B]">
          {o.label}
        </option>
      ))}
    </select>
  );
}
