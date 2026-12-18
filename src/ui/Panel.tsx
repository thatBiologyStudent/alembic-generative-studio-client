import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

export interface SectionProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode;
  icon?: ReactNode;
  /** Slot on the right end of the heading row. */
  action?: ReactNode;
  children?: ReactNode;
}

/** Section with a sentence-case heading (Mezzanine: 11px medium #9C988D) and 14px below it. */
export function Section({ title, icon, action, children, className, ...rest }: SectionProps) {
  return (
    <section className={cx(className)} {...rest}>
      {(title !== undefined || icon !== undefined || action !== undefined) && (
        <div className="mb-3.5 flex items-center gap-1.5">
          {icon !== undefined && <span className="flex text-accent">{icon}</span>}
          {title !== undefined && <div className="text-[11px] font-medium text-[#9C988D]">{title}</div>}
          {action !== undefined && <div className="ml-auto flex items-center gap-2">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
}

/** Raised panel: 12px radius, line border, panel2 background. */
export function Card({ children, className, ...rest }: CardProps) {
  return (
    <div className={cx('rounded-xl border border-line bg-panel2 p-3', className)} {...rest}>
      {children}
    </div>
  );
}
