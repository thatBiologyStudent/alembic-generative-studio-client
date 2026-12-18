import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';
import type { SegmentedOption } from './Segmented';

export interface TabsProps<T extends string> extends Omit<HTMLAttributes<HTMLDivElement>, 'onChange'> {
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  size?: 'sm' | 'md';
  /** Slot at the right end of the bar. */
  trailing?: ReactNode;
  /**
   * 'underline' (default): muted items, active item in bright text with an amber underline.
   * 'pill': a segmented pill group (Mezzanine inspector header) — equal-width items in a
   * rounded container; `size` is ignored (fixed px-2 py-1.5 text-xs).
   */
  variant?: 'underline' | 'pill';
}

export function Tabs<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
  trailing,
  variant = 'underline',
  className,
  ...rest
}: TabsProps<T>) {
  const items = options.map((o) => {
    const active = o.value === value;
    return (
      <button
        key={o.value}
        type="button"
        role="tab"
        aria-selected={active}
        onClick={() => onChange(o.value)}
        className={cx(
          'inline-flex items-center justify-center gap-1 font-medium whitespace-nowrap transition-colors',
          'focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none',
          variant === 'pill'
            ? cx('rounded-md px-2 py-1.5 text-xs', active ? 'bg-[#D99B3E]/15 text-[#E5AB52]' : 'text-[#9C988D] hover:text-[#ECEAE4]')
            : cx(
                '-mb-px border-b-2',
                size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-[13px]',
                active ? 'border-accent text-[#E5AB52]' : 'border-transparent text-muted hover:text-[#ECEAE4]',
              ),
        )}
      >
        {o.icon}
        {o.label}
        {o.count !== undefined && <span className="font-mono text-[10px] text-[#706D64]">{o.count}</span>}
      </button>
    );
  });

  if (variant === 'pill') {
    // the tablist is the pill group itself; trailing sits beside it, outside the tablist
    return (
      <div className={cx('flex min-w-0 flex-1 items-center gap-2', className)}>
        <div
          role="tablist"
          className="grid min-w-0 flex-1 gap-1 rounded-lg bg-[#16161C] p-0.5"
          style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
          {...rest}
        >
          {items}
        </div>
        {trailing !== undefined && <div className="flex shrink-0 items-center gap-2">{trailing}</div>}
      </div>
    );
  }

  return (
    <div className={cx('flex items-center gap-1 border-b border-line', className)} role="tablist" {...rest}>
      {items}
      {trailing !== undefined && <div className="ml-auto flex items-center gap-2 pl-2">{trailing}</div>}
    </div>
  );
}
