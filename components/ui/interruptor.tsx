'use client'

import { Check } from 'lucide-react'
import { cn, haptic } from '@/lib/utils'

/** Fila con un interruptor estilo iOS. */
export function Interruptor({
  etiqueta, activo, onChange, icono, className,
}: {
  etiqueta: string
  activo: boolean
  onChange: (v: boolean) => void
  icono?: React.ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={() => { haptic(6); onChange(!activo) }}
      role="switch"
      aria-checked={activo}
      className={cn(
        'press flex w-full items-center gap-2.5 rounded-xl border border-hairline bg-fill-1 px-4 py-2.5 text-left',
        className,
      )}
    >
      {icono}
      <span className="flex-1 text-[15px] text-label">{etiqueta}</span>
      <span className={cn(
        'relative h-[26px] w-[44px] shrink-0 rounded-pill transition-colors',
        activo ? 'bg-accent-green' : 'bg-fill-3',
      )}>
        <span className={cn(
          'absolute top-[3px] h-5 w-5 rounded-full bg-white transition-all',
          activo ? 'left-[21px]' : 'left-[3px]',
        )} />
      </span>
    </button>
  )
}

/** Fila con una casilla para chulear. */
export function Casilla({
  etiqueta, activo, onChange, className,
}: {
  etiqueta: string
  activo: boolean
  onChange: (v: boolean) => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={() => { haptic(6); onChange(!activo) }}
      role="checkbox"
      aria-checked={activo}
      className={cn(
        'press flex w-full items-center gap-2.5 rounded-xl border border-hairline bg-fill-1 px-4 py-2.5 text-left',
        className,
      )}
    >
      <span className={cn(
        'flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-md border transition-colors',
        activo ? 'border-transparent bg-accent-green text-black' : 'border-label-tertiary',
      )}>
        {activo && <Check size={14} strokeWidth={3} />}
      </span>
      <span className="flex-1 text-[15px] text-label">{etiqueta}</span>
    </button>
  )
}
