import type { FidelityLevel, OptionStatus } from '@forkmap/core';
import * as RadixTooltip from '@radix-ui/react-tooltip';
import {
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleSlash,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { forwardRef } from 'react';
import {
  FIDELITY_DESCRIPTION,
  FIDELITY_LABEL,
  FIDELITY_STEP,
  STATUS_LABEL,
} from '../../model/format';

export const STATUS_ICON: Record<OptionStatus, LucideIcon> = {
  chosen: CircleCheck,
  recommended: Sparkles,
  candidate: CircleDashed,
  dominated: CircleMinus,
  pruned: CircleSlash,
};

export function StatusBadge({
  status,
  compact = false,
}: {
  status: OptionStatus;
  compact?: boolean;
}) {
  const Icon = STATUS_ICON[status];
  return (
    <span className={`status-badge status-${status}${compact ? ' is-compact' : ''}`}>
      <Icon size={12} strokeWidth={2.25} aria-hidden />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function FidelityMeter({
  level,
  showLabel = true,
}: {
  level: FidelityLevel;
  showLabel?: boolean;
}) {
  const step = FIDELITY_STEP[level];
  return (
    <span
      className="fidelity"
      title={FIDELITY_DESCRIPTION[level]}
      aria-label={`${level} ${FIDELITY_LABEL[level]}`}
    >
      <span className="fidelity-level">{level}</span>
      <span className="fidelity-bars" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={i <= step ? 'is-on' : undefined} />
        ))}
      </span>
      {showLabel ? <span className="fidelity-label">{FIDELITY_LABEL[level]}</span> : null}
    </span>
  );
}

/** A diverging bar for a value in [-max, +max]. */
export function ScoreBar({
  value,
  max = 2,
  tone,
  label,
}: {
  value: number;
  max?: number;
  tone?: 'a' | 'b';
  label?: string;
}) {
  const clamped = Math.max(-max, Math.min(max, value));
  const width = max === 0 ? 0 : (Math.abs(clamped) / max) * 50;
  const sign = clamped > 0 ? 'pos' : clamped < 0 ? 'neg' : 'zero';
  return (
    <span
      className={`score-bar${tone ? ` tone-${tone}` : ''}`}
      role="img"
      aria-label={label ?? `score ${value}`}
    >
      <span className="score-bar-axis" />
      <span
        className={`score-bar-fill is-${sign}`}
        style={
          clamped >= 0 ? { left: '50%', width: `${width}%` } : { right: '50%', width: `${width}%` }
        }
      />
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

export const IconButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }
>(function IconButton({ label, active, className, children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      aria-pressed={active}
      className={`icon-button${active ? ' is-active' : ''}${className ? ` ${className}` : ''}`}
      {...rest}
    >
      {children}
    </button>
  );
});

export function Tooltip({
  content,
  children,
  side = 'bottom',
  delay = 300,
}: {
  content: ReactNode;
  children: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
  delay?: number;
}) {
  return (
    <RadixTooltip.Root delayDuration={delay}>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content className="tooltip" side={side} sideOffset={6} collisionPadding={8}>
          {content}
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}

export const TooltipProvider = RadixTooltip.Provider;
