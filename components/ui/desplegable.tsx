'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, Search } from 'lucide-react'
import { haptic } from '@/lib/utils'

/**
 * Lista desplegable: un botón que enseña lo elegido y, al tocarlo, abre la
 * lista debajo, empujando el resto del formulario en vez de taparlo.
 *
 * Es la misma forma que ya tenía el selector de entidad al crear una cuenta, y
 * ahora la comparten la categoría y el medio de pago. Con decenas de opciones,
 * una tira horizontal obligaba a arrastrar a ciegas sin saber cuántas quedaban;
 * una lista con buscador se recorre de un vistazo.
 *
 * No es un `<select>` nativo a propósito: el del sistema no deja enseñar el
 * icono de la categoría ni el logo del banco, que es como se reconocen.
 */
export function Desplegable({
  abierto, onToggle, cabecera, buscar, onBuscar, placeholderBuscar, children,
}: {
  abierto: boolean
  onToggle: () => void
  /** Lo que se ve cerrado: lo elegido ahora. */
  cabecera: React.ReactNode
  /** Si se pasa, la lista lleva buscador arriba. */
  buscar?: string
  onBuscar?: (q: string) => void
  placeholderBuscar?: string
  children: React.ReactNode
}) {
  return (
    <div>
      <button
        type="button"
        aria-expanded={abierto}
        onClick={() => { haptic(6); onToggle() }}
        className="press flex w-full items-center gap-3 rounded-xl border border-hairline bg-fill-2 px-3 py-2.5"
      >
        <span className="flex min-w-0 flex-1 items-center gap-3">{cabecera}</span>
        <motion.span animate={{ rotate: abierto ? 180 : 0 }} transition={{ duration: 0.2 }}>
          <ChevronDown size={18} className="text-label-tertiary" />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {abierto && (
          <motion.div
            key="lista"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-2 rounded-xl border border-hairline bg-fill-1 p-2">
              {onBuscar && (
                <div className="mb-2 flex items-center gap-2 rounded-lg bg-fill-2 px-2.5 py-2">
                  <Search size={14} className="shrink-0 text-label-tertiary" />
                  <input
                    value={buscar ?? ''} onChange={(e) => onBuscar(e.target.value)}
                    placeholder={placeholderBuscar ?? 'Buscar'}
                    // 16 px y no 15: por debajo, iOS amplía la página entera al enfocar.
                    className="w-full bg-transparent text-[16px] text-label placeholder:text-label-tertiary focus:outline-none"
                  />
                </div>
              )}
              <div className="max-h-[260px] overflow-y-auto overscroll-contain">{children}</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Título de un grupo dentro de la lista. */
export function GrupoDesplegable({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="mb-2 last:mb-0">
      <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-label-tertiary">{titulo}</p>
      {children}
    </div>
  )
}

/** Quita tildes y mayúsculas: «credito» tiene que encontrar «Crédito». */
export const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
