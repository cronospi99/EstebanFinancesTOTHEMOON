'use client'

import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, CalendarDays, Plus, Split, Trash2, Undo2, X } from 'lucide-react'
import { Sheet } from '@/components/ui/sheet'
import { Segmented } from '@/components/ui/segmented'
import { AccountPicker } from '@/components/ui/account-picker'
import { CategoryPicker } from '@/components/ui/category-picker'
import { MoneyInput } from '@/components/ui/money-input'
import { Casilla } from '@/components/ui/interruptor'
import { ReembolsoSheet } from './reembolso-sheet'
import { categoriasPara, categoryById } from '@/lib/categories'
import { formatDate, formatKeypad, formatMoney, parseKeypad } from '@/lib/format'
import { esReembolso, reembolsosDe } from '@/lib/reembolsos'
import { useFinance } from '@/lib/store'
import { cn, haptic } from '@/lib/utils'
import type { Account, Transaction } from '@/lib/types'

/** El día de un ISO, en hora local. `slice(0,10)` daría el día en UTC. */
function diaLocal(iso: string) {
  const d = new Date(iso)
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

/**
 * Devuelve el ISO del día elegido conservando la hora original del movimiento.
 * Mover un gasto a otro día no debería reordenarlo dentro de ese día ni
 * mandarlo a las 00:00.
 */
function conNuevoDia(iso: string, dia: string) {
  const original = new Date(iso)
  const [a, m, d] = dia.split('-').map(Number)
  return new Date(
    a, m - 1, d,
    original.getHours(), original.getMinutes(), original.getSeconds(),
  ).toISOString()
}

function etiquetaFecha(dia: string) {
  const hoy = diaLocal(new Date().toISOString())
  if (dia === hoy) return 'Hoy'
  const ayer = new Date(); ayer.setDate(ayer.getDate() - 1)
  if (dia === diaLocal(ayer.toISOString())) return 'Ayer'
  const [a, m, d] = dia.split('-').map(Number)
  return new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(a, m - 1, d))
}

/** Cómo se llama un lado de un traspaso: la cuenta y, si lo hay, su bolsillo. */
function nombreLado(a: Account | undefined, pocketId?: string) {
  if (!a) return 'Cuenta borrada'
  const p = pocketId ? (a.pockets ?? []).find((q) => q.id === pocketId) : undefined
  return p ? `${a.name} · ${p.name}` : a.name
}

/**
 * Edición de un movimiento ya registrado.
 *
 * Todo lo que se puede equivocar al registrar en cinco toques —el valor, el
 * día, la cuenta con la que se pagó— se puede corregir aquí. El saldo de las
 * cuentas lo recuadra el store: deshace el movimiento anterior y aplica el
 * nuevo, así que cambiar de tarjeta mueve el importe de una a otra.
 */
export function EditTransactionSheet({
  transaction, onClose,
}: {
  transaction: Transaction | null
  onClose: () => void
}) {
  const { accounts, transactions, updateTransaction, deleteTransaction, fxRate } = useFinance()
  const [reembolsando, setReembolsando] = useState<Transaction | null>(null)

  const [raw, setRaw] = useState('')
  const [mode, setMode] = useState<'expense' | 'income'>('expense')
  const [categoryId, setCategoryId] = useState('food')
  const [accountId, setAccountId] = useState('')
  const [pocketId, setPocketId] = useState<string | undefined>()
  const [note, setNote] = useState('')
  const [dia, setDia] = useState('')
  const [confirmarBorrado, setConfirmarBorrado] = useState(false)
  const [factura, setFactura] = useState(false)
  /** Trozos del gasto dividido, con el importe en crudo. Vacío = sin dividir. */
  const [trozos, setTrozos] = useState<{ categoryId: string; raw: string }[]>([])

  // Al abrir sobre otro movimiento, el formulario se rellena con el suyo.
  useEffect(() => {
    if (!transaction) return
    setRaw(String(transaction.amount).replace('.', ','))
    setMode(transaction.type === 'income' ? 'income' : 'expense')
    setCategoryId(transaction.categoryId)
    setAccountId(transaction.accountId)
    setPocketId(transaction.pocketId)
    setNote(transaction.description)
    setDia(diaLocal(transaction.occurredAt))
    setConfirmarBorrado(false)
    setFactura(Boolean(transaction.facturaElectronica))
    setTrozos((transaction.splits ?? []).map((p) => ({ categoryId: p.categoryId, raw: String(p.amount).replace('.', ',') })))
  }, [transaction])

  const cuenta = accounts.find((a) => a.id === accountId)
  const currency = cuenta?.currency ?? 'COP'
  const amount = parseKeypad(raw)

  /*
   * Un traspaso se edita a medias, y a propósito.
   *
   * Tiene dos puntas y una de ellas no cabe en este formulario, que solo sabe
   * de una cuenta. Ofrecer «Gasto / Ingreso» sobre uno lo convertía en gasto
   * al guardar: el importe se restaba de la cuenta de origen, la punta de
   * destino se quedaba con el dinero que ya había recibido, y el patrimonio
   * subía o bajaba solo por haber abierto la ficha. Aquí se corrige lo que se
   * teclea mal —cuánto, cuándo, qué nota— y las dos puntas se quedan como
   * están; para cambiarlas se borra y se vuelve a hacer el traspaso.
   */
  const esTraspaso = transaction?.type === 'transfer'
  const destinoCuenta = accounts.find((a) => a.id === transaction?.toAccountId)

  /*
   * Un reembolso tampoco cambia de tipo ni de categoría: es dinero que te
   * devolvieron de un gasto concreto, y pasarlo a «ingreso» o a «gasto» lo
   * soltaría de él. Se corrige cuánto, cuándo y a qué cuenta llegó.
   */
  const esDevolucion = Boolean(transaction && esReembolso(transaction))
  const gastoOrigen = esDevolucion ? transactions.find((t) => t.id === transaction?.reembolsoDe) : undefined
  const devoluciones = useMemo(
    () => (transaction?.type === 'expense' ? reembolsosDe(transactions, transaction.id) : []),
    [transaction, transactions],
  )

  const categorias = useMemo(() => categoriasPara(mode), [mode])

  // Gasto e ingreso no comparten categorías.
  useEffect(() => {
    if (!categorias.some((c) => c.id === categoryId)) setCategoryId(categorias[0]?.id ?? 'other')
  }, [categorias, categoryId])

  const dividido = mode === 'expense' && trozos.length > 1
  const sumaTrozos = trozos.reduce((t, p) => t + parseKeypad(p.raw), 0)
  const faltaTrozos = Math.round((amount - sumaTrozos) * 100) / 100
  const puedeGuardar = Boolean(transaction) && amount > 0 && Boolean(accountId) && (!dividido || faltaTrozos === 0)

  function empezarDivision() {
    haptic(6)
    setTrozos([
      { categoryId, raw: raw },
      { categoryId: categorias.find((c) => c.id !== categoryId)?.id ?? 'other', raw: '' },
    ])
  }

  // Con un solo trozo ya no hay división: queda su categoría.
  useEffect(() => {
    if (trozos.length === 1) { setCategoryId(trozos[0].categoryId); setTrozos([]) }
  }, [trozos])

  function cambiarTrozo(i: number, cambio: Partial<{ categoryId: string; raw: string }>) {
    setTrozos((ts) => ts.map((t, j) => (j === i ? { ...t, ...cambio } : t)))
  }

  function guardar() {
    if (!transaction || !puedeGuardar) return
    haptic([14, 40, 22])

    updateTransaction(transaction.id, {
      amount,
      currency,
      description: note.trim() || (esTraspaso ? 'Transferencia' : categoryById(categoryId).name),
      occurredAt: conNuevoDia(transaction.occurredAt, dia),
      // El tipo, la categoría y las dos puntas de un traspaso no se tocan.
      ...(esTraspaso ? null : esDevolucion ? { accountId, pocketId } : {
        type: mode,
        // Dividido, la categoría principal es la del trozo más grande.
        categoryId: dividido
          ? [...trozos].sort((a, b) => parseKeypad(b.raw) - parseKeypad(a.raw))[0].categoryId
          : categoryId,
        accountId, pocketId,
      }),
      ...(!esTraspaso && !esDevolucion && (dividido || transaction.splits?.length)
        ? { splits: dividido ? trozos.map((p) => ({ categoryId: p.categoryId, amount: parseKeypad(p.raw) })) : undefined }
        : null),
      ...(mode === 'expense' && factura !== Boolean(transaction.facturaElectronica)
        ? { facturaElectronica: factura || undefined }
        : null),
    }).catch(() => {
      /* El cambio ya está en el estado en memoria — ver "cola de escrituras". */
    })

    onClose()
  }

  function borrar() {
    if (!transaction) return
    haptic([18, 30])
    deleteTransaction(transaction.id).catch(() => {})
    onClose()
  }

  return (
    <>
    <Sheet open={Boolean(transaction)} onClose={onClose}>
      <div className="px-5 pb-8 pt-1">
        <h2 className="mb-4 text-center text-[17px] font-semibold">
          {esTraspaso ? 'Editar traspaso' : esDevolucion ? 'Editar reembolso' : 'Editar movimiento'}
        </h2>

        {!esTraspaso && !esDevolucion && (
          <Segmented
            id="editar-tipo" className="mx-auto mb-5 max-w-[220px]"
            value={mode} onChange={(v) => setMode(v)}
            options={[{ value: 'expense' as const, label: 'Gasto' }, { value: 'income' as const, label: 'Ingreso' }]}
          />
        )}

        {/* Valor */}
        <Etiqueta>Valor</Etiqueta>
        <div className="mb-1 flex items-center gap-2 rounded-xl border border-hairline bg-fill-2 px-4 py-3">
          <span className="text-[20px] text-label-secondary">{currency === 'USD' ? 'US$' : '$'}</span>
          <input
            value={raw ? formatKeypad(raw) : ''}
            placeholder="0"
            inputMode="decimal"
            onChange={(e) => {
              // Se conserva una sola coma y como mucho dos decimales.
              const limpio = e.target.value.replace(/[^\d,]/g, '')
              const [ent, ...dec] = limpio.split(',')
              setRaw(dec.length ? `${ent},${dec.join('').slice(0, 2)}` : ent)
            }}
            className={cn(
              'tnum w-full bg-transparent text-[26px] font-semibold placeholder:text-label-tertiary focus:outline-none',
              mode === 'income' ? 'text-accent-green' : 'text-label',
            )}
          />
        </div>
        <div className="mb-5 h-4 px-1">
          {currency === 'USD' && amount > 0 && fxRate > 0 && (
            <span className="tnum text-[12px] text-label-tertiary">≈ {formatMoney(amount * fxRate)}</span>
          )}
        </div>

        {/* Fecha */}
        <Etiqueta>Fecha</Etiqueta>
        <label className="press mb-5 flex cursor-pointer items-center gap-2.5 rounded-xl border border-hairline
                          bg-fill-2 px-4 py-3">
          <CalendarDays size={17} className="shrink-0 text-label-tertiary" />
          <span className="flex-1 text-[16px] text-label">{dia ? etiquetaFecha(dia) : '—'}</span>
          <input
            type="date" value={dia}
            onChange={(e) => { if (e.target.value) { haptic(6); setDia(e.target.value) } }}
            className="w-[26px] bg-transparent text-[15px] text-label-tertiary focus:outline-none"
          />
        </label>

        {esTraspaso ? (
          /* Las dos puntas, solo para leerlas: son lo que hace que el dinero
             cuadre, y este formulario no puede mover las dos a la vez. */
          <>
            <Etiqueta>De dónde a dónde</Etiqueta>
            <div className="mb-5 flex items-center gap-2 rounded-xl border border-hairline bg-fill-2 px-4 py-3">
              <span className="min-w-0 flex-1 truncate text-[15px] text-label">
                {nombreLado(cuenta, transaction?.pocketId)}
              </span>
              <ArrowRight size={15} className="shrink-0 text-label-tertiary" />
              <span className="min-w-0 flex-1 truncate text-right text-[15px] text-label">
                {nombreLado(destinoCuenta, transaction?.toPocketId)}
              </span>
            </div>
          </>
        ) : esDevolucion ? (
          <>
            <Etiqueta>Devuelve parte de</Etiqueta>
            <div className="mb-5 rounded-xl border border-hairline bg-fill-2 px-4 py-3">
              {gastoOrigen ? (
                <>
                  <p className="truncate text-[15px] text-label">{gastoOrigen.description || categoryById(gastoOrigen.categoryId).name}</p>
                  <p className="text-[12px] text-label-tertiary">
                    {formatDate(gastoOrigen.occurredAt)} · {formatMoney(gastoOrigen.amount, gastoOrigen.currency)}
                  </p>
                </>
              ) : (
                <p className="text-[14px] text-label-secondary">Un gasto que ya no está</p>
              )}
            </div>
            <Etiqueta>¿A dónde llegó?</Etiqueta>
            <AccountPicker
              accountId={accountId}
              pocketId={pocketId}
              onChange={(c, b) => { setAccountId(c); setPocketId(b) }}
            />
          </>
        ) : (
          <>
            {/* Medio de pago */}
            <Etiqueta>Medio de pago</Etiqueta>
            <AccountPicker
              accountId={accountId}
              pocketId={pocketId}
              onChange={(c, b) => { setAccountId(c); setPocketId(b) }}
            />

            {/* Categoría, o varias si el gasto está dividido */}
            <div className="mt-3 flex items-center justify-between">
              <Etiqueta>{dividido ? 'Dividido en' : 'Categoría'}</Etiqueta>
              {mode === 'expense' && !dividido && (
                <button
                  type="button" onClick={empezarDivision}
                  className="press mb-2 flex items-center gap-1 px-1 text-[13px] font-medium text-accent-blue"
                >
                  <Split size={14} /> Dividir
                </button>
              )}
            </div>
            {dividido ? (
              <div className="mb-5 space-y-2">
                {trozos.map((p, i) => (
                  <div key={i} className="rounded-xl border border-hairline bg-fill-1 p-2">
                    <div className="mb-2 flex items-center gap-2">
                      <MoneyInput
                        value={p.raw} onChange={(v) => cambiarTrozo(i, { raw: v })}
                        currency={currency} size="sm" className="flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => { haptic(6); setTrozos((ts) => ts.filter((_, j) => j !== i)) }}
                        aria-label="Quitar"
                        className="press-icon shrink-0 p-1.5 text-label-tertiary"
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <CategoryPicker mode="expense" value={p.categoryId} onChange={(c) => cambiarTrozo(i, { categoryId: c })} />
                  </div>
                ))}
                <div className="flex items-center justify-between px-1">
                  <button
                    type="button"
                    onClick={() => { haptic(6); setTrozos((ts) => [...ts, { categoryId: 'other', raw: faltaTrozos > 0 ? String(faltaTrozos).replace('.', ',') : '' }]) }}
                    className="press flex items-center gap-1 text-[13px] font-medium text-accent-blue"
                  >
                    <Plus size={14} /> Categoría
                  </button>
                  {faltaTrozos !== 0 && (
                    <span className="tnum text-[12px] font-medium text-accent-orange">
                      {faltaTrozos > 0 ? 'Faltan' : 'Sobran'} {formatMoney(Math.abs(faltaTrozos), currency)}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="mb-5">
                <CategoryPicker mode={mode} value={categoryId} onChange={setCategoryId} />
              </div>
            )}

            {mode === 'expense' && (
              <Casilla etiqueta="Factura electrónica" activo={factura} onChange={setFactura} className="mb-5" />
            )}

            {/* Lo que te devolvieron de este gasto, y cómo anotar más. */}
            {transaction?.type === 'expense' && mode === 'expense' && (
              <div className="mb-5">
                {devoluciones.length > 0 && (
                  <>
                    <Etiqueta>Te devolvieron</Etiqueta>
                    <div className="mb-2 divide-y divide-hairline rounded-xl border border-hairline bg-fill-1">
                      {devoluciones.map((r) => (
                        <div key={r.id} className="flex items-center gap-3 px-4 py-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[14px] text-label">{r.description}</p>
                            <p className="text-[11px] text-label-tertiary">
                              {formatDate(r.occurredAt)} · {accounts.find((a) => a.id === r.accountId)?.name ?? 'Cuenta'}
                            </p>
                          </div>
                          <span className="tnum shrink-0 text-[14px] font-medium text-accent-green">
                            +{formatMoney(r.amount, r.currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => { haptic(6); setReembolsando(transaction); onClose() }}
                  className="press flex h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-hairline
                             text-[15px] font-medium text-accent-green"
                >
                  <Undo2 size={16} /> Me devolvieron una parte
                </button>
              </div>
            )}
          </>
        )}

        {/* Nota */}
        <Etiqueta>Descripción</Etiqueta>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={esTraspaso ? 'Transferencia' : categoryById(categoryId).name}
          className="mb-6 w-full rounded-xl border border-hairline bg-fill-2 px-4 py-3
                     text-[16px] text-label placeholder:text-label-tertiary
                     focus:border-accent-blue/50 focus:outline-none"
        />

        <motion.button
          whileTap={{ scale: puedeGuardar ? 0.97 : 1 }}
          onClick={guardar}
          disabled={!puedeGuardar}
          className={cn(
            'h-[52px] w-full rounded-2xl text-[17px] font-semibold transition-all duration-200',
            puedeGuardar
              ? 'bg-accent-blue text-white shadow-glow'
              : 'bg-fill-2 text-label-tertiary',
          )}
        >
          Guardar cambios
        </motion.button>

        {/* Borrar pide confirmación: aquí el dedo ya viene de tocar botones. */}
        {confirmarBorrado && devoluciones.length > 0 && (
          <p className="mt-3 px-1 text-center text-[12px] text-label-secondary">
            También se borra{devoluciones.length === 1 ? ' su reembolso' : `n sus ${devoluciones.length} reembolsos`}.
          </p>
        )}
        {confirmarBorrado ? (
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => setConfirmarBorrado(false)}
              className="press h-[46px] flex-1 rounded-2xl border border-hairline text-[15px] font-medium text-label-secondary"
            >
              Cancelar
            </button>
            <button
              onClick={borrar}
              className="press h-[46px] flex-1 rounded-2xl bg-accent-red text-[15px] font-semibold text-white"
            >
              Sí, eliminar
            </button>
          </div>
        ) : (
          <button
            onClick={() => { haptic(6); setConfirmarBorrado(true) }}
            className="press mt-3 flex h-[46px] w-full items-center justify-center gap-2
                       text-[15px] font-medium text-accent-red"
          >
            <Trash2 size={16} /> Eliminar movimiento
          </button>
        )}
      </div>
    </Sheet>
    <ReembolsoSheet gasto={reembolsando} onClose={() => setReembolsando(null)} />
    </>
  )
}

function Etiqueta({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-2 px-1 text-[12px] font-medium uppercase tracking-wider text-label-tertiary">
      {children}
    </p>
  )
}
