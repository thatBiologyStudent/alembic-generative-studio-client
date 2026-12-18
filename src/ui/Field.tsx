import { forwardRef, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { cx } from './cx';

export interface FieldProps extends HTMLAttributes<HTMLDivElement> {
  label?: ReactNode;
  /** Small faint text under the control. */
  hint?: ReactNode;
  children?: ReactNode;
}

export function Field({ label, hint, children, className, ...rest }: FieldProps) {
  return (
    <div className={cx('block', className)} {...rest}>
      {label !== undefined && <div className="mb-1 text-xs font-medium text-muted">{label}</div>}
      {children}
      {hint !== undefined && <div className="mt-1 text-[11px] text-[#706D64]">{hint}</div>}
    </div>
  );
}

const fieldCls =
  'w-full rounded-lg border border-[#2A2A34] bg-[#0E0E12] px-2.5 py-1.5 text-sm text-[#ECEAE4] placeholder:text-[#706D64] transition-colors outline-none' +
  ' focus:border-accent focus-visible:ring-2 focus-visible:ring-accent/40 disabled:cursor-not-allowed disabled:opacity-40';

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx(fieldCls, className)} {...rest} />;
});

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx(fieldCls, 'resize-y', className)} {...rest} />;
});

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  /** Shorthand for <option> children. */
  options?: { value: string; label: string }[];
  children?: ReactNode;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { options, children, className, ...rest },
  ref,
) {
  return (
    <div className="relative">
      <select ref={ref} className={cx(fieldCls, 'appearance-none pr-8', className)} {...rest}>
        {options ? options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>) : children}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted" />
    </div>
  );
});
