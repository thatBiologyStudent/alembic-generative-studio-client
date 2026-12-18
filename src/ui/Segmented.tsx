import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
  icon?: ReactNode;
}

export interface SegmentedProps<T extends string> extends Omit<HTMLAttributes<HTMLDivElement>, 'onChange'> {
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  size?: 'sm' | 'md';
}

/** Pill group: dark track, raised active pill. */
export function Segmented<T extends string>({ value, onChange, options, size = 'md', className, ...rest }: SegmentedProps<T>) {
  return (
    <div
      className={cx('inline-flex items-center gap-0.5 rounded-full border border-[#2A2A34] bg-[#0E0E12] p-0.5', className)}
      {...rest}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cx(
              'inline-flex items-center gap-1 rounded-full font-medium whitespace-nowrap transition-colors',
              'focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none',
              size === 'sm' ? 'h-6 px-2 text-xs' : 'h-7 px-2.5 text-[13px]',
              active ? 'bg-[#D99B3E]/15 text-[#E5AB52]' : 'text-[#9C988D] hover:text-[#ECEAE4]',
            )}
          >
            {o.icon}
            {o.label}
            {o.count !== undefined && <span className="font-mono text-[10px] text-[#706D64]">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
