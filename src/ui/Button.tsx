import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cx } from './cx';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Left icon. Replaced by a spinner while `loading`. */
  icon?: ReactNode;
  /** Square button (icon with no label). */
  iconOnly?: boolean;
  /** Shows a spinner instead of the icon and disables the button. */
  loading?: boolean;
  /** Fully rounded (circle/pill) instead of the default rounded-lg. */
  round?: boolean;
  /**
   * Keep the icon's inherited colour instead of the default amber (Mezzanine icons are amber).
   * Use for exceptions: dialog close X, destructive actions, status icons.
   * Primary/danger variants never amber the icon regardless.
   */
  muteIcon?: boolean;
}

const variants: Record<ButtonVariant, string> = {
  primary: 'border border-transparent bg-accent font-semibold text-[#1A1208] hover:bg-accent2',
  secondary:
    'border border-[#2A2A34] bg-[#17171D] text-[#CFCBC0] hover:border-[#363642] hover:bg-[#202028] hover:text-[#ECEAE4]',
  ghost: 'border border-transparent text-[#CFCBC0] hover:bg-[#202028] hover:text-[#ECEAE4]',
  danger: 'border border-crimson/40 text-crimson hover:bg-crimson/10 hover:text-crimson-hover',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, iconOnly, loading, round, muteIcon, disabled, type, className, children, ...rest },
  ref,
) {
  // Mezzanine: secondary/ghost button icons are amber; primary (dark on amber) and danger keep their own colour
  const amberIcon = (variant === 'secondary' || variant === 'ghost') && !muteIcon && !loading;
  return (
    <button
      ref={ref}
      type={type ?? 'button'}
      disabled={disabled || loading}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-colors select-none',
        round ? 'rounded-full' : 'rounded-lg',
        '[&>svg]:shrink-0',
        'focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none',
        'disabled:cursor-not-allowed disabled:opacity-40',
        size === 'sm' ? 'h-7 text-xs' : 'h-8 text-[13px]',
        // iconOnly: square width only — never emit the size's px alongside (padding would win and squeeze the icon)
        iconOnly ? (size === 'sm' ? 'w-7' : 'w-8') : size === 'sm' ? 'px-2.5' : 'px-3',
        variants[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 size={size === 'sm' ? 12 : 14} className="animate-spin" /> : icon !== undefined && (
        <span className={cx('inline-flex shrink-0 [&>svg]:shrink-0', amberIcon && 'text-accent')}>{icon}</span>
      )}
      {children}
    </button>
  );
});
