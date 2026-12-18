import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

export interface ChipProps extends HTMLAttributes<HTMLElement> {
  icon?: ReactNode;
  /** Mezzanine selected style: amber border, dark amber fill, cream text. */
  active?: boolean;
  /** Renders a <button> instead of a <span> when set. */
  onClick?: () => void;
  children?: ReactNode;
}

/** Small rounded-full tag; button when clickable. */
export function Chip({ icon, active, onClick, children, className, ...rest }: ChipProps) {
  const cls = cx(
    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap transition-colors',
    active ? 'border-accent bg-[#1F1A12] text-[#F6E8CC]' : 'border-[#2A2A34] bg-panel2 text-[#CFCBC0]',
    onClick && 'cursor-pointer hover:border-[#363642] hover:bg-[#202028]',
    onClick && 'focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none',
    className,
  );
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls} {...rest}>
        {icon}
        {children}
      </button>
    );
  }
  return (
    <span className={cls} {...rest}>
      {icon}
      {children}
    </span>
  );
}

export type BadgeTone = 'neutral' | 'amber' | 'green' | 'red' | 'blue';

const badgeTones: Record<BadgeTone, string> = {
  neutral: 'bg-[#9C988D]/12 text-[#9C988D]',
  amber: 'bg-accent/12 text-accent2',
  green: 'bg-[#6BC28B]/12 text-[#6BC28B]',
  red: 'bg-[#E06B78]/12 text-[#E06B78]',
  blue: 'bg-[#7FB0F0]/12 text-[#7FB0F0]',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  children?: ReactNode;
}

/** Tiny uppercase label with a ~12% tinted background. */
export function Badge({ tone = 'neutral', children, className, ...rest }: BadgeProps) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold tracking-[.04em] uppercase',
        badgeTones[tone],
        className,
      )}
      {...rest}
    >
      {children}
    </span>
  );
}
