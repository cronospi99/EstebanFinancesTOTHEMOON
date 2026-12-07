'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { CalendarDays, Undo2 } from 'lucide-react'
import { Sheet } from '@/components/ui/sheet'
import { AccountPicker } from '@/components/ui/account-picker'
import { MoneyInput } from '@/components/ui/money-input'
import { CategoryIcon } from '@/components/ui/category-icon'
import { categoryById } from '@/lib/categories'
import { formatDate, formatMoney, parseKeypad } from '@/lib/format'
import { reembolsadoPorGasto } from '@/lib/reembolsos'
import { useFinance } from '@/lib/store'
import { hoyEnZona, instanteEnDia } from '@/lib/zona'
import { cn, haptic } from '@/lib/utils'
import type { Transaction } from '@/lib/types'

/** Un número como lo teclearía una persona: coma decimal y sin ceros de más. */
const aCrudo = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')

/**
 * «Me devolvieron una parte» de un gasto.
 *
 * Pagaste algo por otra persona y te devuelve su parte. El dinero entra en la
 * cuenta que elijas —por defecto, la misma con la que pagaste, que es la que
 * se quedó corta— y el gasto queda en lo que de verdad te costó. No aparece
 * como ingreso en ningún sitio. Ver `reembolsos.ts`.
 */
export function ReembolsoSheet({
  gasto: abierto, onClose, montoInicial,
}: {
  gasto: Transaction | null
  onClose: () => void
  /** Lo que ya se había tecleado antes de llegar aquí, si se tecleó algo. */
  montoInicial?: number
}) {
  // El último gasto abierto se conserva mientras la hoja se cierra: sin él,
  // el contenido desaparecería en mitad de la animación.
  const ultimo = useRef<Transaction | null>(null)
  if (abierto) ultimo.current = abierto
  const gasto = ultimo.current
  const { accounts, transactions, addTransaction, fxRate } = useFinance()

  const [raw, setRaw] = useState('')
  const [quien, setQuien] = useState('')
  const [accountId, setAccountId] = useState('')
  const [pocketId, setPocketId] = useState<string | undefined>()
  const [dia, setDia] = useState(hoyEnZona())

  useEffect(() => {
    if (!abierto) return
    const gasto = abierto
    setRaw(montoInicial ? aCrudo(montoInicial) : ''); setQuien(''); setDia(hoyEnZona())
    // Si la cuenta del gasto ya no existe, la primera que haya.
    const sigue = accounts.some((a) => a.id === gasto.accountId)
    setAccountId(sigue ? gasto.accountId : accounts[0]?.id ?? '')
    setPocketId(sigue ? gasto.pocketId : undefined)
    // Solo al abrir sobre otro gasto: no se pisa lo que se está tecleando.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto?.id])

  const devuelto = useMemo(
    () => (gasto ? reembolsadoPorGasto(transactions, fxRate).get(gasto.id) ?? 0 : 0),
    [gasto, transactions, fxRate],
  )
  if (!gasto) return null

  const cat = categoryById(gasto.categoryId)
  const monedaGasto = gasto.currency ?? 'COP'
  const cuenta = accounts.find((a) => a.id === accountId)
  const moneda = cuenta?.currency ?? monedaGasto
  const falta = Math.max(0, gasto.amount - devuelto)
  const amount = parseKeypad(raw)
  // El tope solo se puede comprobar en la misma moneda; entre pesos y dólares
  // se deja pasar y lo recorta el informe (un gasto nunca baja de cero).
  const pasa = moneda === monedaGasto && amount > falta + 0.005
  const puedeGuardar = amount > 0 && Boolean(accountId) && !pasa

  function guardar() {
    if (!gasto || !puedeGuardar) return
    haptic([14, 40, 22])
    const nombre = quien.trim()
    addTransaction({
      accountId,
      pocketId,
      // La categoría del gasto: es lo que permite verlo junto a él.
      categoryId: gasto.categoryId,
      amount,
      type: 'income',
      currency: moneda,
      description: `Reembolso${nombre ? ` de ${nombre}` : ''} · ${gasto.description || cat.name}`,
      occurredAt: instanteEnDia(dia),
      reembolsoDe: gasto.id,
      source: 'manual',
    }).catch(() => { /* Ya está en el estado en memoria — ver "cola de escrituras". */ })
    onClose()
  }

  const atajos = moneda === monedaGasto && falta > 0
    ? [
        { etiqueta: 'La mitad', valor: Math.min(falta, gasto.amount / 2) },
        { etiqueta: 'Todo lo que falta', valor: falta },
      ]
    : []

  return (
    <Sheet open={Boolean(abierto)} onClose={onClose}>
      <div className="px-5 pb-8 pt-1">
        <h2 className="mb-1 text-center text-[17px] font-semibold">Me devolvieron una parte</h2>
        <p className="mb-5 text-center text-[13px] text-label-secondary">
          Vuelve a tu cuenta y descuenta el gasto. No cuenta como ingreso.
        </p>

        {/* El gasto que se está devolviendo */}
        <div className="mb-5 flex items-center gap-3 rounded-2xl border border-hairline bg-fill-1 p-3">
          <CategoryIcon icon={cat.icon} color={cat.color} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-medium text-label">{gasto.description || cat.name}</p>
            <p className="text-[12px] text-label-tertiary">
              {formatDate(gasto.occurredAt)} · pagaste {formatMoney(gasto.amount, monedaGasto)}
            </p>
            {devuelto > 0 && (
              <p className="text-[12px] text-accent-green">
                Ya te devolvieron {formatMoney(devuelto, monedaGasto)} · falta {formatMoney(falta, monedaGasto)}
              </p>
            )}
          </div>
        </div>

        <Etiqueta>¿Cuánto te devolvieron?</Etiqueta>
        <MoneyInput value={raw} onChange={setRaw} currency={moneda} autoFocus className="mb-2" />
        <div className="mb-5 flex min-h-[28px] flex-wrap items-center gap-2 px-1">
          {atajos.map((a) => (
            <button
              type="button"
              key={a.etiqueta}
              onClick={() => { haptic(6); setRaw(aCrudo(a.valor)) }}
              className="press rounded-pill border border-hairline px-3 py-1 text-[12px] font-medium text-label-secondary"
            >
              {a.etiqueta} · {formatMoney(a.valor, moneda)}
            </button>
          ))}
          {pasa && (
            <span className="text-[12px] text-accent-orange">
              Es más de lo que falta por devolver ({formatMoney(falta, monedaGasto)}).
            </span>
          )}
        </div>

        <Etiqueta>¿A dónde llegó?</Etiqueta>
        <AccountPicker
          accountId={accountId}
          pocketId={pocketId}
          onChange={(c, b) => { setAccountId(c); setPocketId(b) }}
        />

        <Etiqueta>¿Quién te lo devolvió?</Etiqueta>
        <input
          value={quien}
          onChange={(e) => setQuien(e.target.value)}
          placeholder="Opcional: el nombre de tu amigo"
          className="mb-5 w-full rounded-xl border border-hairline bg-fill-2 px-4 py-3
                     text-[16px] text-label placeholder:text-label-tertiary
                     focus:border-accent-blue/50 focus:outline-none"
        />

        <Etiqueta>Fecha</Etiqueta>
        <label className="mb-6 flex items-center gap-2.5 rounded-xl border border-hairline bg-fill-2 px-4 py-3">
          <CalendarDays size={17} className="shrink-0 text-label-tertiary" />
          <input
            type="date" value={dia} max={hoyEnZona()}
            onChange={(e) => e.target.value && setDia(e.target.value)}
            className="flex-1 bg-transparent text-[16px] text-label focus:outline-none"
          />
        </label>

        <motion.button
          whileTap={{ scale: puedeGuardar ? 0.97 : 1 }}
          onClick={guardar}
          disabled={!puedeGuardar}
          className={cn(
            'flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-[17px] font-semibold transition-all duration-200',
            puedeGuardar ? 'bg-accent-green text-black' : 'bg-fill-2 text-label-tertiary',
          )}
        >
          <Undo2 size={18} /> Registrar reembolso
        </motion.button>
      </div>
    </Sheet>
  )
}

function Etiqueta({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-2 px-1 text-[12px] font-medium uppercase tracking-wider text-label-tertiary">
      {children}
    </p>
  )
}
