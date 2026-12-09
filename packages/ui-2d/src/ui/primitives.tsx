import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import * as ProgressPrimitive from '@radix-ui/react-progress';
import * as SeparatorPrimitive from '@radix-ui/react-separator';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { cva, type VariantProps } from 'class-variance-authority';
import clsx from 'clsx';
import { Check, ChevronsUpDown } from 'lucide-react';

/** Variant generator for tactile hardware buttons using class-variance-authority. */
export const uiButton = cva('ac-btn', {
  variants: {
    intent: {
      default: '',
      primary: 'ac-btn-primary',
      allow: 'ac-allow',
      deny: 'ac-deny',
      danger: 'ac-btn-danger',
      ghost: 'ac-btn-ghost',
    },
    size: {
      md: '',
      sm: 'ac-btn-small',
      block: 'ac-btn-block',
    },
  },
  defaultVariants: {
    intent: 'default',
    size: 'md',
  },
});

export type UiButtonVariants = VariantProps<typeof uiButton>;

/** Radix UI Checkbox styled as a machined tactile toggle keycap. */
export function UiCheckbox({
  id,
  checked,
  onCheckedChange,
  label,
  className,
}: {
  id?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: ReactNode;
  className?: string;
}) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className={clsx('ac-ui-check', className)}>
      <CheckboxPrimitive.Root
        id={fieldId}
        checked={checked}
        onCheckedChange={(v) => onCheckedChange(v === true)}
        className="ac-ui-check-box"
      >
        <CheckboxPrimitive.Indicator className="ac-ui-check-ind">
          <Check size={12} strokeWidth={3} aria-hidden="true" />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <label htmlFor={fieldId} className="ac-ui-check-label">
        {label}
      </label>
    </div>
  );
}

/** Radix UI Progress bar replacing native browser <meter> with a calibrated instrument gauge. */
export function UiProgress({
  value,
  max = 100,
  label,
  tone = 'default',
  className,
}: {
  value: number;
  max?: number;
  label?: string;
  tone?: 'default' | 'low' | 'ok';
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round((value / max) * 100)));
  return (
    <ProgressPrimitive.Root
      value={pct}
      max={100}
      aria-label={label}
      className={clsx('ac-ui-prog', tone === 'low' && 'ac-ui-prog-low', tone === 'ok' && 'ac-ui-prog-ok', className)}
    >
      <ProgressPrimitive.Indicator
        className="ac-ui-prog-fill"
        style={{ transform: `translateX(-${100 - pct}%)` }}
      />
    </ProgressPrimitive.Root>
  );
}

/**
 * Integrated hardware selector capsule: inline etched label + custom chevron,
 * zero native OS dropdown chrome, full keyboard & testing-library compatibility.
 */
export function UiSelectField({
  label,
  hideLabel = false,
  id,
  className,
  children,
  ...rest
}: {
  label: string;
  hideLabel?: boolean;
  children: ReactNode;
} & SelectHTMLAttributes<HTMLSelectElement>) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className={clsx('ac-ui-select-wrap', hideLabel && 'ac-ui-select-compact', className)}>
      <label htmlFor={fieldId} className={hideLabel ? 'ac-sr' : 'ac-ui-select-tag'}>
        {label}
      </label>
      <div className="ac-ui-select-inner">
        <select id={fieldId} className="ac-ui-select" {...rest}>
          {children}
        </select>
        <ChevronsUpDown size={13} strokeWidth={2} className="ac-ui-select-ico" aria-hidden="true" />
      </div>
    </div>
  );
}

/**
 * Two-zone hardware input deck: recessed label header integrated directly into the
 * input frame (eliminates generic stacked-label-over-box AI styling).
 */
export function UiInputField({
  label,
  id,
  icon,
  required,
  className,
  ...rest
}: {
  label?: string;
  icon?: ReactNode;
} & InputHTMLAttributes<HTMLInputElement>) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className={clsx('ac-ui-field', className)}>
      {label ? (
        <label htmlFor={fieldId} className="ac-ui-field-head">
          <span>{label}</span>
          {required ? <span className="ac-ui-req" aria-hidden="true" /> : null}
        </label>
      ) : null}
      <div className="ac-ui-field-well">
        {icon ? <span className="ac-ui-field-ico" aria-hidden="true">{icon}</span> : null}
        <input id={fieldId} required={required} className="ac-ui-input" {...rest} />
      </div>
    </div>
  );
}

/** Hardware textarea deck matching UiInputField. */
export function UiTextareaField({
  label,
  id,
  required,
  className,
  ...rest
}: {
  label?: string;
} & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className={clsx('ac-ui-field', className)}>
      {label ? (
        <label htmlFor={fieldId} className="ac-ui-field-head">
          <span>{label}</span>
          {required ? <span className="ac-ui-req" aria-hidden="true" /> : null}
        </label>
      ) : null}
      <div className="ac-ui-field-well">
        <textarea id={fieldId} required={required} className="ac-ui-textarea" {...rest} />
      </div>
    </div>
  );
}

/**
 * Precision linear hardware fader (OP-1 / mixer potentiometer style)
 * replacing native browser <input type="range"> while preserving full accessibility.
 */
export function UiFader({
  min = 0,
  max,
  value,
  onChange,
  ariaLabel,
  ariaLabelledBy,
  ariaValueText,
  ticks,
}: {
  min?: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaValueText?: string;
  ticks?: ReactNode;
}) {
  const pct = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;
  return (
    <div className="ac-ui-fader">
      <div className="ac-ui-fader-track" aria-hidden="true">
        <div className="ac-ui-fader-fill" style={{ width: `${pct}%` }} />
        <div className="ac-ui-fader-cap" style={{ left: `${pct}%` }}>
          <span className="ac-ui-fader-notch" />
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-valuetext={ariaValueText}
        className="ac-ui-fader-native"
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {ticks}
    </div>
  );
}

/** Radix UI Separator. */
export function UiSeparator({ className }: { className?: string }) {
  return <SeparatorPrimitive.Root decorative className={clsx('ac-ui-sep', className)} />;
}

/** Radix UI Tooltip provider + compact hardware tooltip. */
export const UiTooltipProvider = TooltipPrimitive.Provider;

export function UiTooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
  return (
    <TooltipPrimitive.Root delayDuration={250}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content sideOffset={6} className="ac-ui-tip">
          {content}
          <TooltipPrimitive.Arrow className="ac-ui-tip-arrow" />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
