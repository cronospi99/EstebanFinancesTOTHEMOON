'use client'

import { useEffect, useState } from 'react'
import { PiggyBank, Repeat, Trash2 } from 'lucide-react'
import { Sheet } from '@/components/ui/sheet'
import { MoneyInput } from '@/components/ui/money-input'
import { Interruptor } from '@/components/ui/interruptor'
import { CategoryIcon } from '@/components/ui/category-icon'
import { categoryById } from '@/lib/categories'
import { formatMoney, parseKeypad } from '@/lib/format'
import { useFinance } from '@/lib/store'
import { cn, haptic } from '@/lib/utils'
import type { Bolsillo } from '@/lib/store'

/**
 * Editar un presupuesto: el tope del mes y el del día.
 *
 * Antes solo se podía cambiar el importe, y desde un campo diminuto dentro de
 * la fila que aparecía al pulsar «Editar». Los dos topes viven juntos porque
 * son la misma decisión a dos plazos: cuánto cabe en el mes y cuánto conviene
 * gastar de una sentada.
 */
export function BudgetSheet({
  bolsillo, onClose, onApartar,
}: {
  /** El presupuesto a editar, o `null` con la hoja cerrada. */
  bolsillo: Bolsillo | null
  onClose: () => void
  /** Salta a apartar dinero. Sin esto habría que cerrar e ir a buscarlo. */
  onApartar?: (categoryId: string) => void
}) {
  const { setBudget, removeBudget, setRollover, budgets } = useFinance()
  const [mes, setMes] = useState('')
  const [dia, setDia] = useState('')
  const [arrastrar, setArrastrar] = useState(false)

  // Al abrir con otro presupuesto hay que recargar los campos: la hoja se
  // reutiliza y si no, se editaría el nuevo con las cifras del anterior.
  useEffect(() => {
    if (!bolsillo) return
    setMes(String(Math.round(bolsillo.amount)))
    setDia(bolsillo.dailyCap ? String(Math.round(bolsillo.dailyCap)) : '')
    setArrastrar(Boolean(budgets.find((b) => b.categoryId === bolsillo.categoryId)?.rollover))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bolsillo])

  const cat = bolsillo ? categoryById(bolsillo.categoryId) : null
  const importe = parseKeypad(mes)

  return (
    <Sheet open={Boolean(bolsillo)} onClose={onClose}>
      <div className="px-5 pb-8 pt-1">
        <div className="mb-5 flex items-center justify-center gap-2">
          {cat && <CategoryIcon icon={cat.icon} color={cat.color} size="sm" />}
          <h2 className="text-[17px] font-semibold">{cat?.name ?? 'Presupuesto'}</h2>
        </div>

        {/* El estado del bolsillo, arriba: es lo que se viene a mirar cuando
            se abre esto desde un anillo del resumen. */}
        {bolsillo && bolsillo.asignado > 0 && (
          <div className="mb-4 grid grid-cols-2 gap-3 rounded-xl bg-fill-1 p-3">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-label-tertiary">Apartado</p>
              <p className="tnum text-[15px] font-semibold text-label">{formatMoney(bolsillo.asignado)}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-label-tertiary">Queda</p>
              <p className={cn('tnum text-[15px] font-semibold', bolsillo.disponible < 0 ? 'text-accent-red' : 'text-accent-green')}>
                {formatMoney(bolsillo.disponible)}
              </p>
            </div>
          </div>
        )}

        {onApartar && bolsillo && (
          <button
            onClick={() => { haptic(6); onApartar(bolsillo.categoryId) }}
            className="press mb-4 flex h-[46px] w-full items-center justify-center gap-2 rounded-2xl
                       border border-hairline bg-fill-1 text-[15px] font-medium text-accent-blue"
          >
            <PiggyBank size={16} />
            Apartar dinero
          </button>
        )}

        <label className="mb-2 block px-1 text-[12px] font-medium uppercase tracking-wider text-label-tertiary">
          Tope del mes
        </label>
        <MoneyInput value={mes} onChange={setMes} placeholder="500.000" className="mb-4" />

        <label className="mb-2 block px-1 text-[12px] font-medium uppercase tracking-wider text-label-tertiary">
          Tope diario (opcional)
        </label>
        <MoneyInput value={dia} onChange={setDia} placeholder="Sin tope" className="mb-3" />

        <Interruptor
          etiqueta="Pasar sobrante al mes siguiente"
          activo={arrastrar}
          onChange={setArrastrar}
          icono={<Repeat size={16} className="shrink-0 text-label-tertiary" />}
          className="mb-2"
        />
        {bolsillo && bolsillo.arrastre !== 0 && (
          <p className={cn('tnum mb-3 px-1 text-[12px]', bolsillo.arrastre > 0 ? 'text-accent-green' : 'text-accent-red')}>
            {bolsillo.arrastre > 0 ? '+' : '−'}{formatMoney(Math.abs(bolsillo.arrastre))} del mes anterior
          </p>
        )}
        <div className="mb-3" />

        <button
          onClick={() => {
            if (!bolsillo || importe <= 0) return
            haptic([14, 40, 22])
            // `null` y no `undefined`: uno borra el tope diario y el otro
            // significaría «déjalo como estaba», que aquí sería un error.
            setBudget(bolsillo.categoryId, importe, parseKeypad(dia) > 0 ? parseKeypad(dia) : null)
            if (arrastrar !== Boolean(budgets.find((b) => b.categoryId === bolsillo.categoryId)?.rollover)) {
              setRollover(bolsillo.categoryId, arrastrar)
            }
            onClose()
          }}
          disabled={importe <= 0}
          className="press mb-3 h-[52px] w-full rounded-2xl bg-accent-blue text-[17px] font-semibold text-white
                     shadow-glow disabled:bg-fill-2 disabled:text-label-tertiary disabled:shadow-none"
        >
          Guardar
        </button>

        <button
          onClick={() => {
            if (!bolsillo) return
            haptic([16, 30])
            removeBudget(bolsillo.categoryId)
            onClose()
          }}
          className="press flex h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-hairline
                     text-[15px] font-medium text-accent-red"
        >
          <Trash2 size={16} />
          Quitar presupuesto
        </button>
        {Boolean(bolsillo?.asignado) && (
          <p className="mt-2 px-1 text-center text-[12px] leading-relaxed text-label-tertiary">
            Se devolverán {formatMoney(bolsillo!.asignado)} al saldo libre de sus cuentas.
          </p>
        )}
      </div>
    </Sheet>
  )
}
