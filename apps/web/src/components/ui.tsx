import { LoaderCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useI18n } from '../i18n';

/** Piezas básicas de interfaz. Todo lo visual común vive aquí para mantener la coherencia. */

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

type Variant = 'primary' | 'solid' | 'outline' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-tape text-denim hover:bg-[#f7cf4f] active:bg-tape-deep font-semibold',
  solid: 'bg-denim text-chalk hover:bg-denim-soft font-semibold',
  outline: 'border border-denim/25 bg-paper text-denim hover:border-denim font-medium',
  ghost: 'text-denim hover:bg-denim/6 font-medium',
  danger: 'border border-selvedge/30 bg-paper text-selvedge hover:bg-selvedge/5 font-medium',
};

export function Button({
  variant = 'outline',
  size = 'md',
  loading,
  icon,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: ReactNode;
}) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-55',
        size === 'sm' && 'h-9 px-3.5 text-sm',
        size === 'md' && 'h-11 px-5 text-[15px]',
        size === 'lg' && 'h-14 px-7 text-lg',
        VARIANTS[variant],
        className,
      )}
    >
      {loading ? <LoaderCircle className="size-[1.1em] animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}

export function Spinner({ label, className }: { label?: string; className?: string }) {
  const { t } = useI18n();
  return (
    <div role="status" className={cx('flex items-center gap-2 text-stone', className)}>
      <LoaderCircle className="size-5 animate-spin" aria-hidden />
      <span>{label ?? t('common.loading')}</span>
    </div>
  );
}

/** Selector de opciones como chips. Selección única (con deselección) o múltiple. */
export function ChipGroup<T extends string>({
  options,
  labels,
  value,
  onChange,
  multiple,
  max,
  name,
}: {
  options: readonly T[];
  labels: Record<T, string>;
  value: T[];
  onChange(next: T[]): void;
  multiple?: boolean;
  max?: number;
  name: string;
}) {
  const toggle = (opt: T) => {
    const on = value.includes(opt);
    if (!multiple) return onChange(on ? [] : [opt]);
    if (on) return onChange(value.filter((v) => v !== opt));
    if (max && value.length >= max) return onChange([...value.slice(1), opt]);
    onChange([...value, opt]);
  };
  return (
    <div role="group" aria-label={name} className="flex flex-wrap gap-2">
      {options.map((opt) => {
        const on = value.includes(opt);
        return (
          <button
            key={opt}
            type="button"
            aria-pressed={on}
            onClick={() => toggle(opt)}
            className={cx(
              'h-9 rounded-full border px-3.5 text-sm transition-colors',
              on ? 'border-denim bg-denim text-chalk' : 'border-line bg-paper text-denim hover:border-denim/50',
            )}
          >
            {labels[opt]}
          </button>
        );
      })}
    </div>
  );
}

/** Escala 1-5 (formalidad, abrigo) o un número pequeño (cuántos outfits). */
export function Segmented({
  values,
  value,
  onChange,
  name,
  ends,
}: {
  values: number[];
  value: number | null;
  onChange(v: number | null): void;
  name: string;
  ends?: [string, string];
}) {
  return (
    <div>
      <div role="radiogroup" aria-label={name} className="flex overflow-hidden rounded-lg border border-line bg-paper">
        {values.map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(value === v ? null : v)}
            className={cx(
              'h-10 flex-1 border-l border-line text-sm font-semibold first:border-l-0',
              value === v ? 'bg-denim text-chalk' : 'text-denim hover:bg-chalk',
            )}
          >
            {v}
          </button>
        ))}
      </div>
      {ends && (
        <div className="mt-1 flex justify-between text-xs text-stone">
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </div>
      )}
    </div>
  );
}

export function PageHeader({ title, children, back }: { title: string; children?: ReactNode; back?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 pt-6">
      <div className="min-w-0">
        {back}
        <h1 className="text-[2rem] font-bold tracking-tight text-balance sm:text-[2.5rem]">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-lg border-l-4 border-selvedge bg-paper px-4 py-3 text-sm text-selvedge">
      {children}
    </p>
  );
}

export function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border-l-4 border-tape bg-paper px-4 py-3 text-sm">
      <div>{children}</div>
      {action}
    </div>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-7">
      <h2 className="text-lg font-semibold">{title}</h2>
      {hint && <p className="mb-3 mt-0.5 text-sm text-stone">{hint}</p>}
      <div className={hint ? '' : 'mt-3'}>{children}</div>
    </section>
  );
}
