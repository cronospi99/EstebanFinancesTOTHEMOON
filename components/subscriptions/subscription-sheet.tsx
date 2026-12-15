'use client'

import { useEffect, useMemo, useState } from 'react'
import { Ban, CalendarDays, Check, Minus, Plus, Search, Trash2, Undo2 } from 'lucide-react'
import { Sheet } from '@/components/ui/sheet'
import { MoneyInput } from '@/components/ui/money-input'
import { Segmented } from '@/components/ui/segmented'
import { AccountPicker } from '@/components/ui/account-picker'
import { Desplegable, GrupoDesplegable, normalizar } from '@/components/ui/desplegable'
import { ServiceBadge } from './service-badge'
import {
  CICLOS, SERVICIOS, colorDe, costeAnual, costeMensual, servicioPorNombre,
} from '@/lib/suscripciones'
import { formatMoney, parseKeypad } from '@/lib/format'
import { useFinance } from '@/lib/store'
import { cn, haptic } from '@/lib/utils'
import { hoyEnZona } from '@/lib/zona'
import type { Currency, SubCycle, Subscription } from '@/lib/types'

export const COLORES_SUB = [
  '#0A84FF', '#E50914', '#1DB954', '#FF9F0A', '#BF5AF2', '#10A37F', '#FF375F', '#8E8E93',
]

/**
 * El catálogo de A a Z, agrupado por la inicial.
 *
 * Antes iba en una tira horizontal con los más comunes primero, y se cortaba
 * por la derecha sin decir cuántos quedaban. En una lista con buscador el
 * orden por probabilidad deja de servir —se busca un nombre, no se recorre—, y
 * el alfabético es el que el ojo sabe recorrer sin leerlo todo, como los
 * contactos del teléfono. Las operadoras van en la misma lista: el recibo del
 * celular es de Claro o de Movistar, y así se buscan.
 */
const ORDENADOS = [...SERVICIOS].sort((a, b) =>
  a.name.localeCompare(b.name, 'es', { sensitivity: 'base', numeric: true }))

/** Palabras con las que se busca una categoría sin saber el nombre de la marca. */
const SINONIMOS: Partial<Record<(typeof SERVICIOS)[number]['grupo'], string>> = {
  'Telefonía': 'celular plan movil linea operador',
  'Video': 'peliculas series streaming tv',
  'Música': 'musica audio podcast audiolibros',
  'Juegos': 'videojuegos consola gamer',
  'IA': 'inteligencia artificial chat',
  'Nube y trabajo': 'nube almacenamiento oficina trabajo',
}

const inicial = (nombre: string) => {
  const c = normalizar(nombre).charAt(0).toUpperCase()
  return /[A-Z]/.test(c) ? c : '#'
}

/**
 * Alta y edición de una suscripción.
 *
 * Con `sub` a `null` crea; con una, edita. El importe que se pide es el del
 * ciclo —lo que cobran cada vez— y no el prorrateo mensual: es lo que dice el
 * recibo y lo único que el usuario sabe sin hacer cuentas. El promedio lo
 * calcula la app y lo enseña debajo, que es justo al revés de como se pide en
 * casi todas partes.
 */
export function SubscriptionSheet({
  open, sub, indice, onClose,
}: {
  open: boolean
  sub: Subscription | null
  /** Cuántas hay ya, para elegir color al crear. */
  indice: number
  onClose: () => void
}) {
  const { accounts, addSubscription, updateSubscription, deleteSubscription } = useFinance()

  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState<Currency>('COP')
  const [cycle, setCycle] = useState<SubCycle>('mensual')
  const [anchorAt, setAnchorAt] = useState(hoyEnZona())
  const [accountId, setAccountId] = useState('')
  const [esPrueba, setEsPrueba] = useState(false)
  const [trialEndsAt, setTrialEndsAt] = useState('')
  const [comparten, setComparten] = useState(1)
  const [note, setNote] = useState('')
  const [color, setColor] = useState(COLORES_SUB[0])
  /** El color se sigue solo al elegir servicio hasta que alguien lo toca. */
  const [colorAMano, setColorAMano] = useState(false)
  /** Si está abierta la lista de servicios, y lo que se busca en ella. */
  const [eligiendoServicio, setEligiendoServicio] = useState(false)
  const [buscar, setBuscar] = useState('')
  const [confirmarBorrado, setConfirmarBorrado] = useState(false)

  // Se recargan al abrir: la hoja se reutiliza entre suscripciones y entre
  // crear y editar, así que sin esto se editaría una con los datos de otra.
  useEffect(() => {
    if (!open) return
    setName(sub?.name ?? '')
    setAmount(sub ? String(Math.round(sub.amount)) : '')
    setCurrency(sub?.currency ?? 'COP')
    setCycle(sub?.cycle ?? 'mensual')
    setAnchorAt(sub?.anchorAt ?? hoyEnZona())
    setAccountId(sub?.accountId ?? '')
    setEsPrueba(Boolean(sub?.trialEndsAt))
    setTrialEndsAt(sub?.trialEndsAt ?? '')
    setComparten(Math.max(1, Math.round(sub?.sharedWith ?? 1)))
    setNote(sub?.note ?? '')
    setColor(sub?.color ?? COLORES_SUB[indice % COLORES_SUB.length])
    setColorAMano(Boolean(sub))
    // Al crear, la lista viene abierta: es lo primero que se elige. Al editar
    // viene cerrada, con el servicio a la vista, porque casi nunca se cambia.
    setEligiendoServicio(!sub)
    setBuscar('')
    setConfirmarBorrado(false)
  }, [open, sub, indice])

  /** Elegir del catálogo rellena el nombre y, si nadie lo tocó, el color. */
  const elegirServicio = (nombre: string) => {
    haptic(6)
    setEligiendoServicio(false)
    setBuscar('')
    setName(nombre)
    const conocido = servicioPorNombre(nombre)
    if (conocido && !colorAMano) setColor(conocido.color)
  }

  const elegido = servicioPorNombre(name)

  /** Lo que se busca: por nombre, por alias y por la categoría. */
  const porLetra = useMemo(() => {
    const q = normalizar(buscar)
    const lista = q
      ? ORDENADOS.filter((s) =>
          [s.name, ...(s.alias ?? []), s.grupo, SINONIMOS[s.grupo] ?? '']
            .some((t) => normalizar(t).includes(q)))
      : ORDENADOS
    const grupos = new Map<string, typeof ORDENADOS>()
    for (const s of lista) {
      const l = inicial(s.name)
      grupos.set(l, [...(grupos.get(l) ?? []), s])
    }
    return [...grupos.entries()]
  }, [buscar])

  /** Lo escrito no coincide con ningún servicio: se ofrece usarlo tal cual. */
  const propio = Boolean(buscar.trim()) && !servicioPorNombre(buscar)

  const monto = parseKeypad(amount)
  const listo = Boolean(name.trim()) && monto > 0
  const previa = { amount: monto, cycle }
  const cuenta = accounts.find((a) => a.id === accountId)

  const guardar = () => {
    if (!listo) return
    haptic([14, 40, 22])
    const campos = {
      name: name.trim(),
      amount: monto,
      currency,
      cycle,
      anchorAt,
      accountId: accountId || undefined,
      trialEndsAt: esPrueba && trialEndsAt ? trialEndsAt : undefined,
      // Uno es «la pago yo solo», que es lo mismo que no repartirla: se guarda
      // vacío para que no haya dos formas de decir lo mismo.
      sharedWith: comparten > 1 ? comparten : undefined,
      cancelled: sub?.cancelled ?? false,
      note: note.trim() || undefined,
      color,
    }
    if (sub) updateSubscription(sub.id, campos)
    else addSubscription(campos)
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose}>
      <div className="px-5 pb-8 pt-1">
        <h2 className="mb-5 text-center text-[17px] font-semibold">
          {sub ? 'Editar suscripción' : 'Nueva suscripción'}
        </h2>

        {/* ---- Servicio ---------------------------------------------------- */}
        <label className="mb-2 block px-1 text-[12px] font-medium uppercase tracking-wider text-label-tertiary">
          Qué servicio
        </label>
        <div className="mb-4">
          <Desplegable
            abierto={eligiendoServicio}
            onToggle={() => {
              // Al abrir con un nombre escrito a mano, el buscador lo trae
              // puesto: así se corrige sin volver a teclearlo entero.
              if (!eligiendoServicio) setBuscar(name.trim() && !servicioPorNombre(name) ? name.trim() : '')
              setEligiendoServicio((v) => !v)
            }}
            buscar={buscar}
            onBuscar={setBuscar}
            placeholderBuscar="Buscar o escribir uno"
            cabecera={
              name.trim() ? (
                <>
                  <ServiceBadge sub={{ name, color: colorDe({ name, color }) }} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-left text-[16px] font-medium text-label">
                    {name.trim()}
                  </span>
                  {elegido && (
                    <span className="shrink-0 text-[11px] text-label-tertiary">{elegido.grupo}</span>
                  )}
                </>
              ) : (
                <>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-dashed border-hairline text-label-tertiary">
                    <Search size={15} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-left text-[16px] text-label-tertiary">
                    Elegir servicio
                  </span>
                </>
              )
            }
          >
            {porLetra.map(([letra, lista]) => (
              <GrupoDesplegable key={letra} titulo={letra}>
                {lista.map((s) => {
                  const activo = elegido?.name === s.name
                  return (
                    <button
                      type="button"
                      key={s.name}
                      onClick={() => elegirServicio(s.name)}
                      className={cn(
                        'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors',
                        activo ? 'bg-fill-3' : 'active:bg-fill-2',
                      )}
                    >
                      <ServiceBadge sub={s} size="sm" />
                      <span className="min-w-0 flex-1 truncate text-[15px] text-label">{s.name}</span>
                      <span className="shrink-0 text-[11px] text-label-tertiary">{s.grupo}</span>
                      {activo && <Check size={16} className="shrink-0 text-accent-blue" />}
                    </button>
                  )
                })}
              </GrupoDesplegable>
            ))}

            {/* Lo que no está en el catálogo se usa tal cual, desde el mismo
                buscador: el parqueadero o el gimnasio no van a estar nunca. Va al
                final, debajo de lo que sí coincide. */}
            {propio && (
              <button
                type="button"
                onClick={() => elegirServicio(buscar.trim())}
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors active:bg-fill-2"
              >
                <ServiceBadge sub={{ name: buscar.trim(), color: '' }} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] text-label">Usar «{buscar.trim()}»</span>
                  <span className="block text-[11px] text-label-tertiary">Se guarda con ese nombre</span>
                </span>
                <Plus size={16} className="shrink-0 text-accent-blue" />
              </button>
            )}

            {!porLetra.length && !propio && (
              <p className="px-2 py-6 text-center text-[13px] text-label-secondary">Escribe el nombre del servicio.</p>
            )}
          </Desplegable>
        </div>

        {/* ---- Importe y moneda -------------------------------------------- */}
        <label className="mb-2 block px-1 text-[12px] font-medium uppercase tracking-wider text-label-tertiary">
          Cuánto cobran cada vez
        </label>
        <MoneyInput
          value={amount} onChange={setAmount} currency={currency}
          placeholder={currency === 'USD' ? '20' : '44.900'} className="mb-3"
        />
        <Segmented
          id="moneda-sub" className="mb-4"
          value={currency} onChange={setCurrency}
          options={[
            { value: 'COP' as Currency, label: 'Pesos (COP)' },
            { value: 'USD' as Currency, label: 'Dólares (USD)' },
          ]}
        />

        {/* ---- Ciclo -------------------------------------------------------- */}
        <label className="mb-2 block px-1 text-[12px] font-medium uppercase tracking-wider text-label-tertiary">
          Cada cuánto
        </label>
        <div className="mb-2 flex flex-wrap gap-2">
          {CICLOS.map((c) => (
            <button
              key={c.value}
              onClick={() => { haptic(6); setCycle(c.value) }}
              className={cn(
                'press rounded-pill border px-3.5 py-2 text-[13px] font-medium transition-colors',
                cycle === c.value
                  ? 'border-transparent bg-accent-blue text-white'
                  : 'border-hairline text-label-secondary',
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
        {/* El promedio, en el momento de teclearlo: es la cifra que cambia la
            decisión, y verla después de guardar ya no sirve de nada. */}
        {monto > 0 && cycle !== 'mensual' && (
          <p className="mb-4 px-1 text-[12px] text-label-tertiary">
            Son {formatMoney(Math.round(costeMensual(previa)), currency)} al mes en promedio
            {' '}y {formatMoney(Math.round(costeAnual(previa)), currency)} al año.
          </p>
        )}
        {monto > 0 && cycle === 'mensual' && (
          <p className="mb-4 px-1 text-[12px] text-label-tertiary">
            Son {formatMoney(Math.round(costeAnual(previa)), currency)} al año.
          </p>
        )}

        {/* ---- Próximo cobro ------------------------------------------------ */}
        <label className="mb-2 block px-1 text-[12px] font-medium uppercase tracking-wider text-label-tertiary">
          Próximo cobro
        </label>
        <CampoFecha className="mb-4" value={anchorAt} onChange={setAnchorAt} />

        {/* ---- Medio de pago ------------------------------------------------ */}
        <label className="mb-2 block px-1 text-[12px] font-medium uppercase tracking-wider text-label-tertiary">
          Con qué se paga
        </label>
        <AccountPicker
          accountId={accountId}
          onChange={(id) => setAccountId(id)}
          sinBolsillos
          opcional="Sin especificar"
        />
        {/* Se dice antes de guardar: ver el cobro en otra moneda en la lista
            sin haberlo esperado parece un error. */}
        {cuenta && cuenta.currency !== currency ? (
          <p className="mb-4 px-1 text-[12px] leading-relaxed text-label-tertiary">
            Se anota en {cuenta.currency === 'USD' ? 'dólares' : 'pesos'} con la tasa del día.
          </p>
        ) : (
          <div className="mb-4" />
        )}

        {/* ---- Prueba gratis ------------------------------------------------ */}
        <Interruptor
          etiqueta="Es una prueba gratis"
          activo={esPrueba}
          onChange={(v) => {
            setEsPrueba(v)
            // Una prueba sin fecha no avisa de nada: se propone un mes, que es
            // lo que dura casi siempre.
            if (v && !trialEndsAt) setTrialEndsAt(anchorAt)
          }}
        />
        {esPrueba && (
          <>
            <CampoFecha className="mb-1 mt-3" value={trialEndsAt} onChange={setTrialEndsAt} />
          </>
        )}

        {/* ---- Compartida ---------------------------------------------------- */}
        <div className="mb-4 mt-3 rounded-xl border border-hairline bg-fill-1 px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[15px] text-label">La comparten</p>
              <p className="mt-0.5 text-[12px] text-label-tertiary">
                Contándote a ti. La pagas tú entera.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Paso icono={<Minus size={15} />} onClick={() => setComparten((n) => Math.max(1, n - 1))} desactivado={comparten <= 1} etiqueta="Uno menos" />
              <span className="tnum w-7 text-center text-[17px] font-semibold text-label">{comparten}</span>
              <Paso icono={<Plus size={15} />} onClick={() => setComparten((n) => Math.min(20, n + 1))} etiqueta="Uno más" />
            </div>
          </div>
          {comparten > 1 && monto > 0 && (
            <p className="mt-2 text-[12px] text-label-tertiary">
              De tu bolsillo salen {formatMoney(Math.round(costeMensual(previa) / comparten), currency)} al
              mes; el resto te lo deben.
            </p>
          )}
        </div>

        {/* ---- Nota y color --------------------------------------------------- */}
        <label className="mb-2 block px-1 text-[12px] font-medium uppercase tracking-wider text-label-tertiary">
          Nota (opcional)
        </label>
        <input
          value={note} onChange={(e) => setNote(e.target.value)}
          placeholder="Plan familiar con los primos"
          className="mb-4 w-full rounded-xl border border-hairline bg-fill-2 px-4 py-3 text-[16px]
                     text-label placeholder:text-label-tertiary focus:border-accent-blue/50 focus:outline-none"
        />

        <label className="mb-2 block px-1 text-[12px] font-medium uppercase tracking-wider text-label-tertiary">
          Color
        </label>
        <div className="mb-5 flex flex-wrap gap-2">
          {COLORES_SUB.map((c) => (
            <button
              key={c}
              onClick={() => { haptic(6); setColor(c); setColorAMano(true) }}
              aria-label={`Color ${c}`}
              className={cn(
                'h-9 w-9 rounded-full transition-transform',
                color === c ? 'scale-110 ring-2 ring-ring-sel' : 'opacity-70',
              )}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>

        {/* La previa: la tarjeta tal cual va a quedar en la lista. */}
        {name.trim() && (
          <div
            className="mb-5 flex items-center gap-3 rounded-[22px] px-4 py-3"
            style={{ backgroundColor: colorDe({ name, color }) }}
          >
            <ServiceBadge sub={{ name, color }} />
            <span className="truncate text-[17px] font-bold" style={{ color: '#FFFFFF' }}>
              {name.trim()}
            </span>
          </div>
        )}

        <button
          onClick={guardar}
          disabled={!listo}
          className="press h-[52px] w-full rounded-2xl bg-accent-blue text-[17px] font-semibold text-white
                     shadow-glow disabled:bg-fill-2 disabled:text-label-tertiary disabled:shadow-none"
        >
          {sub ? 'Guardar' : 'Registrar suscripción'}
        </button>

        {sub && (
          <>
            {/* Cancelar no es borrar: lo que dejaste de pagar en marzo sigue
                explicando por qué el gasto de este año bajó. */}
            <button
              onClick={() => {
                haptic(8)
                updateSubscription(sub.id, { cancelled: !sub.cancelled })
                onClose()
              }}
              className="press mt-3 flex h-[46px] w-full items-center justify-center gap-2 rounded-2xl
                         border border-hairline text-[15px] font-medium text-label-secondary"
            >
              {sub.cancelled ? <><Undo2 size={16} /> Volver a activarla</> : <><Ban size={16} /> Marcarla como cancelada</>}
            </button>

            {confirmarBorrado ? (
              <div className="mt-3 rounded-2xl border border-accent-red/30 bg-accent-red/[0.08] p-4">
                <p className="mb-3 text-center text-[13px] leading-relaxed text-label">
                  Desaparece de la lista y de los totales. Si solo dejaste de
                  pagarla, mejor márcala como cancelada.
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setConfirmarBorrado(false)}
                    className="press flex-1 rounded-xl border border-hairline py-2.5 text-[14px] text-label-secondary"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={() => { haptic([20, 40]); deleteSubscription(sub.id); onClose() }}
                    className="press flex-1 rounded-xl bg-accent-red py-2.5 text-[14px] font-semibold text-white"
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => { haptic(8); setConfirmarBorrado(true) }}
                className="press mt-3 flex h-[46px] w-full items-center justify-center gap-2 rounded-2xl
                           border border-hairline text-[15px] font-medium text-accent-red"
              >
                <Trash2 size={16} />
                Eliminar
              </button>
            )}
          </>
        )}
      </div>
    </Sheet>
  )
}

/**
 * El campo de fecha, con su icono y sin salirse de la hoja.
 *
 * El `<input type="date">` de iOS se pinta con un ancho mínimo propio que no
 * respeta el `w-full`: en el teléfono la caja de «Próximo cobro» se salía por
 * la derecha. La regla global de `globals.css` le quita ese ancho; la caja de
 * fuera, con `overflow-hidden`, es la red por si alguna versión de iOS lo
 * vuelve a intentar: lo que sobre se recorta dentro y el borde queda en su
 * sitio.
 */
function CampoFecha({
  value, onChange, className,
}: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <div
      className={cn(
        'relative flex items-center overflow-hidden rounded-xl border border-hairline bg-fill-2',
        'focus-within:border-accent-blue/50',
        className,
      )}
    >
      <CalendarDays size={17} className="pointer-events-none absolute left-4 text-label-tertiary" />
      <input
        type="date" value={value} onChange={(e) => onChange(e.target.value)}
        className={cn(
          'w-full min-w-0 bg-transparent py-3 pl-11 pr-4 text-[16px] text-label focus:outline-none',
          // El indicador del calendario de Chrome se estira invisible sobre
          // toda la caja: un clic en cualquier parte abre el selector, y no
          // queda un segundo icono de calendario al otro lado.
          '[&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0',
          '[&::-webkit-calendar-picker-indicator]:h-auto [&::-webkit-calendar-picker-indicator]:w-auto',
          '[&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0',
        )}
      />
    </div>
  )
}

function Interruptor({
  etiqueta, activo, onChange,
}: { etiqueta: string; activo: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => { haptic(6); onChange(!activo) }}
      className="press flex w-full items-center justify-between rounded-xl border border-hairline
                 bg-fill-1 px-4 py-3 text-left"
    >
      <span className="text-[15px] text-label">{etiqueta}</span>
      <span
        className={cn(
          'flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors',
          activo ? 'bg-accent-green' : 'bg-fill-4',
        )}
      >
        <span className={cn('h-5 w-5 rounded-full bg-white transition-transform', activo && 'translate-x-4')} />
      </span>
    </button>
  )
}

function Paso({
  icono, onClick, desactivado, etiqueta,
}: { icono: React.ReactNode; onClick: () => void; desactivado?: boolean; etiqueta: string }) {
  return (
    <button
      onClick={() => { haptic(6); onClick() }}
      disabled={desactivado}
      aria-label={etiqueta}
      className="press-icon flex h-8 w-8 items-center justify-center rounded-full border border-hairline
                 text-label disabled:opacity-35"
    >
      {icono}
    </button>
  )
}
