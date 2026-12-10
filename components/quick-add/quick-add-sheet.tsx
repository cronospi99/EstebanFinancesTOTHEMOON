'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import { CalendarDays, Check, Mic, Undo2 } from 'lucide-react'
import { Sheet } from '@/components/ui/sheet'
import { Segmented } from '@/components/ui/segmented'
import { AccountPicker } from '@/components/ui/account-picker'
import { CategoryPicker } from '@/components/ui/category-picker'
import { Desplegable } from '@/components/ui/desplegable'
import { Casilla } from '@/components/ui/interruptor'
import { CategoryIcon } from '@/components/ui/category-icon'
import { ReembolsoSheet } from '@/components/expenses/reembolso-sheet'
import { Keypad, ThousandsKey } from './keypad'
import { FotoFactura, type LecturaFactura } from './foto-factura'
import { RecomendadorTarjeta } from '@/components/accounts/recomendador-tarjeta'
import { categoriasPara, categoryById } from '@/lib/categories'
import { formatDate, formatKeypad, formatMoney, parseKeypad } from '@/lib/format'
import { reembolsadoPorGasto } from '@/lib/reembolsos'
import { useFinance } from '@/lib/store'
import { useVoice } from '@/lib/use-voice'
import { interpretarDictado } from '@/lib/voice'
import { cn, haptic } from '@/lib/utils'
import { hoyEnZona, instanteEnDia, sumarDias } from '@/lib/zona'
import type { Transaction, TxSource } from '@/lib/types'

type Mode = 'expense' | 'income'

/*
 * El día de hoy sale de la zona del usuario, no de UTC.
 *
 * Era el fallo que hacía aparecer los movimientos al día siguiente:
 * `toISOString()` pasa a UTC antes de recortar el día, y a las once de la
 * noche en Bogotá en UTC ya es mañana. Así que el formulario traía puesta la
 * fecha de mañana, la etiqueta decía «Hoy» tan tranquila, y el movimiento se
 * guardaba de verdad un día adelante.
 */
function etiquetaFecha(dia: string) {
  const hoy = hoyEnZona()
  if (dia === hoy) return 'Hoy'
  if (dia === sumarDias(hoy, -1)) return 'Ayer'
  const [a, m, d] = dia.split('-').map(Number)
  return new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short' }).format(new Date(a, m - 1, d))
}

export function QuickAddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { accounts, transactions, addTransaction, fxRate } = useFinance()
  /*
   * «Me devolvieron una parte», desde el botón de siempre.
   *
   * Cuando un amigo te pasa su parte, lo natural es abrir esto y tocar
   * «Ingreso». Pero no lo es: es un gasto que se deshace. Así que en el modo
   * ingreso se ofrece elegir de qué gasto es, y se pasa a la hoja de
   * reembolso con el valor ya tecleado.
   */
  const [eligiendoGasto, setEligiendoGasto] = useState(false)
  const [reembolsando, setReembolsando] = useState<Transaction | null>(null)
  const [montoReembolso, setMontoReembolso] = useState(0)

  const [raw, setRaw] = useState('')
  const [mode, setMode] = useState<Mode>('expense')
  const [categoryId, setCategoryId] = useState('food')
  const [accountId, setAccountId] = useState('')
  const [pocketId, setPocketId] = useState<string | undefined>()
  const [note, setNote] = useState('')
  const [saved, setSaved] = useState(false)
  const [fecha, setFecha] = useState(hoyEnZona)
  const [merchant, setMerchant] = useState<string | undefined>()
  const [factura, setFactura] = useState(false)
  /*
   * Quién puso lo que hay en el formulario.
   *
   * Se guarda con el movimiento porque no todos merecen la misma confianza:
   * lo que leyó una foto puede estar mal y conviene poder encontrarlo después.
   * Cambia a 'manual' en cuanto alguien toca el teclado, que es la señal de
   * que una persona revisó la cifra.
   */
  const [origen, setOrigen] = useState<TxSource>('manual')

  const account = accounts.find((a) => a.id === accountId)

  /** Los gastos de los últimos tres meses a los que aún les falta algo por devolver. */
  const gastosRecientes = useMemo(() => {
    if (mode !== 'income') return []
    const desde = sumarDias(hoyEnZona(), -90)
    const devuelto = reembolsadoPorGasto(transactions, fxRate)
    return transactions
      .filter((t) => t.type === 'expense' && t.occurredAt.slice(0, 10) >= desde && (devuelto.get(t.id) ?? 0) < t.amount)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, 40)
  }, [mode, transactions, fxRate])
  const currency = account?.currency ?? 'COP'

  const categories = useMemo(() => categoriasPara(mode), [mode])

  useEffect(() => {
    if (!accounts.length) return
    if (!accounts.some((a) => a.id === accountId)) setAccountId(accounts[0].id)
  }, [accounts, accountId])

  // Gasto e ingreso no comparten categorías: al cambiar de modo, la elegida
  // puede dejar de existir.
  useEffect(() => {
    if (!categories.some((c) => c.id === categoryId)) setCategoryId(categories[0]?.id ?? 'other')
  }, [categories, categoryId])

  useEffect(() => {
    if (open) return
    const t = setTimeout(() => {
      setRaw(''); setNote(''); setSaved(false); setMode('expense'); setPocketId(undefined)
      setFecha(hoyEnZona())
      setMerchant(undefined); setOrigen('manual'); setFactura(false)
    }, 350)
    return () => clearTimeout(t)
  }, [open])

  /** Dictado: rellena monto, categoría y tipo de una sola frase. */
  const voz = useVoice((texto) => {
    const d = interpretarDictado(texto)
    haptic([12, 30])
    if (d.amount !== null) {
      // Se guarda con la coma decimal que espera el resto del formulario.
      setRaw(String(d.amount).replace('.', ','))
    }
    if (d.categoryId) setCategoryId(d.categoryId)
    setMode(d.type)
    if (d.note) setNote(d.note)
    setOrigen('voz')
  })

  /**
   * Lo que se leyó de la foto de una factura.
   *
   * Rellena y no guarda: el formulario queda listo y con el botón a un toque,
   * pero la última palabra la tiene quien mira. Un OCR sobre papel térmico se
   * equivoca lo suficiente como para que guardar a ciegas sea mala idea.
   *
   * La fecha solo se toca si la factura traía una y no es futura. Un tiquete
   * mal leído puede dar «2062» y eso mandaría el gasto a un mes que nadie va
   * a mirar.
   */
  function aplicarFactura(l: LecturaFactura) {
    if (l.monto > 0) setRaw(String(l.monto).replace('.', ','))
    if (l.tipo === 'income' || l.tipo === 'expense') setMode(l.tipo)
    if (l.categoryId) setCategoryId(l.categoryId)
    if (l.comercio) { setMerchant(l.comercio); setNote(l.comercio) }
    else if (l.descripcion) setNote(l.descripcion)
    if (l.dia && l.dia <= hoyEnZona()) setFecha(l.dia)
    setOrigen('foto')
  }

  const amount = parseKeypad(raw)
  const canSave = amount > 0 && Boolean(accountId)

  function pushDigit(d: string) {
    // Tocar el teclado es la señal de que una persona revisó la cifra.
    setOrigen((o) => (o === 'manual' ? o : 'manual'))
    setRaw((prev) => {
      if (d === ',') return prev.includes(',') ? prev : (prev || '0') + ','
      const [, dec] = prev.split(',')
      if (dec !== undefined && dec.length >= 2) return prev // dos decimales bastan
      if (prev === '0') return d
      return (prev + d).slice(0, 15)
    })
  }

  function handleSave() {
    if (!canSave) return
    haptic([14, 40, 22])
    setSaved(true)

    // El cierre no espera a la escritura remota. El movimiento ya está en
    // pantalla y guardado en el dispositivo; si la petición tarda —o no vuelve
    // nunca, que es lo que pasa al reanudar la app en iOS— la hoja se quedaba
    // abierta con el visto puesto y el fondo bloqueado detrás. Se ve idéntico
    // a una app colgada, y sin barra de direcciones no había cómo salir.
    addTransaction({
      accountId,
      pocketId,
      categoryId,
      amount,
      type: mode,
      currency,
      description: note.trim() || merchant || categoryById(categoryId).name,
      merchant,
      source: origen,
      occurredAt: instanteEnDia(fecha),
      ...(mode === 'expense' && factura ? { facturaElectronica: true } : null),
    }).catch(() => {
      /* El movimiento ya está en el estado en memoria. La escritura remota no
         se reintenta todavía — ver "cola de escrituras" en el README. */
    })

    setTimeout(onClose, 620)
  }

  if (open && !accounts.length) {
    return (
      <Sheet open={open} onClose={onClose}>
        <div className="px-5 pb-8 pt-4 text-center">
          <h2 className="text-[17px] font-semibold text-label">Primero crea una cuenta</h2>
          <p className="mx-auto mt-2 max-w-[260px] text-[14px] leading-relaxed text-label-secondary">
            Necesitas una cuenta para registrar gastos.
          </p>
          <Link
            href="/gastos" onClick={onClose}
            className="mt-5 inline-flex h-[48px] items-center justify-center rounded-2xl bg-accent-blue
                       px-6 text-[16px] font-semibold text-white shadow-glow"
          >
            Ir a Cuentas
          </Link>
        </div>
      </Sheet>
    )
  }

  return (
    <>
    <Sheet open={open} onClose={onClose}>
      <div className="px-5 pb-6 pt-1">
        <Segmented
          id="quickadd" className="mx-auto mb-4 max-w-[220px]"
          value={mode} onChange={(v) => setMode(v)}
          options={[{ value: 'expense', label: 'Gasto' }, { value: 'income', label: 'Ingreso' }]}
        />

        {/* Monto */}
        <div className="mb-1 flex h-[62px] items-center justify-center">
          <AnimatePresence mode="wait">
            {saved ? (
              <motion.div
                key="saved"
                initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', damping: 14, stiffness: 380 }}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-green/20 text-accent-green"
              >
                <Check size={30} strokeWidth={3} />
              </motion.div>
            ) : (
              <motion.div key="amount" className="flex items-baseline gap-1.5">
                <span className={cn('text-[24px] font-light', raw ? 'text-label-secondary' : 'text-label-tertiary')}>
                  {currency === 'USD' ? 'US$' : '$'}
                </span>
                <span
                  className={cn(
                    'tnum text-[50px] font-semibold leading-none transition-colors',
                    raw ? (mode === 'income' ? 'text-accent-green' : 'text-label') : 'text-label-tertiary',
                  )}
                >
                  {formatKeypad(raw)}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Equivalencia y atajo de miles */}
        <div className="mb-4 flex h-6 items-center justify-center gap-3">
          {currency === 'USD' && amount > 0 && (
            <span className="tnum text-[12px] text-label-tertiary">≈ {formatMoney(amount * fxRate)}</span>
          )}
          {!saved && <ThousandsKey onPress={() => setRaw((p) => (p && !p.includes(',') ? p + '000' : p))} disabled={!raw || raw.includes(',')} />}
          {!saved && <FotoFactura onLeida={aplicarFactura} />}
          {!saved && voz.soportado && (
            <button
              onClick={() => { haptic(10); voz.estado === 'escuchando' ? voz.stop() : voz.start() }}
              aria-label={voz.estado === 'escuchando' ? 'Detener dictado' : 'Dictar movimiento'}
              className={cn(
                'press flex items-center gap-1.5 rounded-pill border px-3 py-1 text-[13px] font-semibold transition-colors',
                voz.estado === 'escuchando'
                  ? 'border-transparent bg-accent-red text-white'
                  : 'border-hairline text-label-secondary',
              )}
            >
              <Mic size={13} />
              {voz.estado === 'escuchando' ? 'Escuchando' : 'Dictar'}
            </button>
          )}
        </div>

        {/* Lo que se va entendiendo, para que el usuario vea si acertó. */}
        {voz.estado === 'escuchando' && (
          <motion.p
            initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}
            className="mb-3 min-h-[18px] text-center text-[13px] italic text-label-secondary"
          >
            {voz.parcial || 'Di por ejemplo: cuarenta y cinco mil en comida'}
          </motion.p>
        )}
        {voz.estado === 'error' && (
          <p className="mb-3 text-center text-[12px] text-accent-orange">
            No se pudo escuchar. Revisa el permiso del micrófono.
          </p>
        )}

        {/* ¿Es lo que te devolvió un amigo? Entonces no es un ingreso. */}
        {mode === 'income' && gastosRecientes.length > 0 && (
          <div className="mb-3">
            <Desplegable
              abierto={eligiendoGasto}
              onToggle={() => setEligiendoGasto((o) => !o)}
              cabecera={
                <>
                  <Undo2 size={17} className="shrink-0 text-accent-green" />
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-[15px] font-medium text-label">¿Te devolvieron parte de un gasto?</span>
                    <span className="block truncate text-[12px] text-label-tertiary">Elige el gasto: no contará como ingreso</span>
                  </span>
                </>
              }
            >
              {gastosRecientes.map((g) => {
                const c = categoryById(g.categoryId)
                return (
                  <button
                    type="button"
                    key={g.id}
                    onClick={() => {
                      haptic(6)
                      setMontoReembolso(amount)
                      setReembolsando(g)
                      setEligiendoGasto(false)
                      onClose()
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left active:bg-fill-2"
                  >
                    <CategoryIcon icon={c.icon} color={c.color} size="xs" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] text-label">{g.description || c.name}</span>
                      <span className="block text-[11px] text-label-tertiary">{formatDate(g.occurredAt)}</span>
                    </span>
                    <span className="tnum shrink-0 text-[13px] text-label-secondary">{formatMoney(g.amount, g.currency)}</span>
                  </button>
                )
              })}
            </Desplegable>
          </div>
        )}

        {/* Categorías */}
        <div className="mb-3">
          <CategoryPicker mode={mode} value={categoryId} onChange={setCategoryId} />
        </div>

        {/* Medio de pago */}
        <AccountPicker
          accountId={accountId}
          pocketId={pocketId}
          onChange={(cuenta, bolsillo) => { setAccountId(cuenta); setPocketId(bolsillo) }}
          // Solo en el gasto: un ingreso puede entrar en una cuenta a cero, y
          // ahí esconderla sería esconder justo la que hace falta.
          soloConSaldo={mode === 'expense'}
        />

        {/*
          Con cuál conviene pagar, justo donde se elige con qué se paga.
          Compacto y solo en los gastos: en un ingreso la pregunta no existe.
        */}
        {mode === 'expense' && (
          <div className="mb-3">
            <RecomendadorTarjeta monto={amount} compacto />
          </div>
        )}

        {/* Fecha: por defecto hoy, para no estorbar el caso rápido. */}
        <label className="press mb-3 flex cursor-pointer items-center gap-2.5 rounded-xl border border-hairline
                          bg-fill-1 px-4 py-2.5">
          <CalendarDays size={16} className="shrink-0 text-label-tertiary" />
          <span className="flex-1 text-[15px] text-label">{etiquetaFecha(fecha)}</span>
          <input
            type="date" value={fecha} max={hoyEnZona()}
            onChange={(e) => { haptic(6); setFecha(e.target.value || hoyEnZona()) }}
            className="w-[26px] bg-transparent text-[15px] text-label-tertiary focus:outline-none"
          />
        </label>

        {mode === 'expense' && (
          <Casilla etiqueta="Factura electrónica" activo={factura} onChange={setFactura} className="mb-3" />
        )}

        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Nota (opcional)"
          className="mb-3 w-full rounded-xl border border-hairline bg-fill-1 px-4 py-2.5
                     text-[16px] text-label placeholder:text-label-tertiary
                     focus:border-accent-blue/50 focus:outline-none"
        />

        <Keypad
          onDigit={pushDigit}
          onDelete={() => setRaw((p) => p.slice(0, -1))}
          decimalDisabled={raw.includes(',')}
        />

        <motion.button
          whileTap={{ scale: canSave ? 0.97 : 1 }}
          onClick={handleSave}
          disabled={!canSave}
          className={cn(
            'mt-3 h-[52px] w-full rounded-2xl text-[17px] font-semibold transition-all duration-200',
            canSave
              ? mode === 'income' ? 'bg-accent-green text-black' : 'bg-accent-blue text-white shadow-glow'
              : 'bg-fill-2 text-label-tertiary',
          )}
        >
          {mode === 'income' ? 'Registrar ingreso' : 'Registrar gasto'}
        </motion.button>
      </div>
    </Sheet>
    <ReembolsoSheet gasto={reembolsando} montoInicial={montoReembolso} onClose={() => setReembolsando(null)} />
    </>
  )
}
