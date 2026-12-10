// Small UI kit on Radix primitives, styled with the app's own CSS variables (kit.css). Radix gives the behaviour
// (keyboard, focus, ARIA, collision-aware popovers); the look stays CircuitLab's.
import * as RSlider from '@radix-ui/react-slider';
import * as RSwitch from '@radix-ui/react-switch';
import * as RSelect from '@radix-ui/react-select';
import * as RTooltip from '@radix-ui/react-tooltip';
import * as RDialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import './kit.css';

export function Slider({ value, min = 0, max = 100, step = 1, onChange, label, format, className }: {
  value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void; label: string; format?: (v: number) => string; className?: string;
}) {
  const text = format ? format(value) : String(value);
  return (
    <div className={'k-slider' + (className ? ' ' + className : '')}>
      <RSlider.Root className="k-slider-root" value={[value]} min={min} max={max} step={step} onValueChange={v => onChange(v[0])} aria-label={label}>
        <RSlider.Track className="k-slider-track"><RSlider.Range className="k-slider-range" /></RSlider.Track>
        <RSlider.Thumb className="k-slider-thumb" aria-label={label} aria-valuetext={text} />
      </RSlider.Root>
      <output className="k-slider-val" aria-hidden>{text}</output>
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <RSwitch.Root className="k-switch" checked={checked} onCheckedChange={onChange} aria-label={label}>
      <RSwitch.Thumb className="k-switch-thumb" />
    </RSwitch.Root>
  );
}

export function Select({ value, onChange, options, label, className }: {
  value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; label: string; className?: string;
}) {
  return (
    <RSelect.Root value={value} onValueChange={onChange}>
      <RSelect.Trigger className={'k-select' + (className ? ' ' + className : '')} aria-label={label}>
        <RSelect.Value />
        <RSelect.Icon className="k-select-icon"><svg viewBox="0 0 20 20" width={14} height={14} aria-hidden><path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" /></svg></RSelect.Icon>
      </RSelect.Trigger>
      <RSelect.Portal>
        <RSelect.Content className="k-select-menu" position="popper" sideOffset={6}>
          <RSelect.Viewport className="k-select-vp">
            {options.map(o => (
              <RSelect.Item key={o.value} value={o.value} className="k-select-item">
                <RSelect.ItemText>{o.label}</RSelect.ItemText>
                <RSelect.ItemIndicator className="k-select-check">✓</RSelect.ItemIndicator>
              </RSelect.Item>
            ))}
          </RSelect.Viewport>
        </RSelect.Content>
      </RSelect.Portal>
    </RSelect.Root>
  );
}

export function TipProvider({ children }: { children: ReactNode }) {
  return <RTooltip.Provider delayDuration={350} skipDelayDuration={200}>{children}</RTooltip.Provider>;
}
export function Tip({ label, children, side = 'bottom' }: { label: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <RTooltip.Root>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content className="k-tip" side={side} sideOffset={6} collisionPadding={8}>{label}<RTooltip.Arrow className="k-tip-arrow" /></RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  );
}

/** A modal dialog: focus is trapped inside and returns to where it was on close; Escape and the backdrop close it. */
export function Modal({ open, onOpenChange, title, children, className }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; children: ReactNode; className?: string }) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="k-overlay" />
        <RDialog.Content className={'k-dialog' + (className ? ' ' + className : '')} aria-describedby={undefined}>
          <RDialog.Title className="sr-only">{title}</RDialog.Title>
          {children}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
