import type { HTMLAttributes, ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'

export const FLOATING_PANEL_CLASSES =
  'bg-slate-950/85 backdrop-blur-md border border-slate-800/80 shadow-2xl rounded-xl'

export interface FloatingPanelProps extends HTMLAttributes<HTMLDivElement> {
  children?: ReactNode
}

export function FloatingPanel({ className, children, ...rest }: FloatingPanelProps) {
  return (
    <div className={twMerge(FLOATING_PANEL_CLASSES, className)} {...rest}>
      {children}
    </div>
  )
}
