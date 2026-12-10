'use client'

import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Card, CardHeader } from '@/components/ui/card'
import { formatCompact, formatDia, formatMoney } from '@/lib/format'
import { COLOR_EVENTO, proyectarLiquidez, type EventoLiquidez } from '@/lib/liquidez'
import { estadoPrestamo } from '@/lib/prestamos'
import { useDeudas, useFinance, useMovimientosNetos } from '@/lib/store'
import { usePrestamos } from '@/lib/use-prestamos'
import { anioMes, diaSemana, hoyEnZona, primeroDeMes, sumarDias } from '@/lib/zona'
import { cn, haptic } from '@/lib/utils'

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]
const SEMANA = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
/** Hasta cuántos meses hacia adelante se puede mirar. */
const MAX_MESES = 11

/**
 * Calendario de pagos: cuotas, suscripciones, tarjetas, deudas, ingresos y
 * cobros de préstamos, cada día con sus puntos. Reutiliza el motor de la
 * proyección de liquidez, sin el gasto corriente estimado.
 */
export function CalendarioPagos() {
  const { accounts, subscriptions, recurringIncomes, fxRate } = useFinance()
  const transactions = useMovimientosNetos()
  const deudas = useDeudas()
  const { prestamos, pagos, disponibilidad } = usePrestamos()
  const hoy = hoyEnZona()
  const [desplazamiento, setDesplazamiento] = useState(0)
  const [elegido, setElegido] = useState<string | null>(null)

  const [anioHoy, mesHoy] = anioMes(hoy)
  const desde = primeroDeMes(anioHoy, mesHoy + desplazamiento)
  const hasta = sumarDias(primeroDeMes(anioHoy, mesHoy + desplazamiento + 1), -1)
  const [anio, mes] = anioMes(desde)

  const porDia = useMemo(() => {
    const dias = Math.max(1, Math.round((Date.parse(hasta) - Date.parse(hoy)) / 86_400_000))
    const p = proyectarLiquidez({
      accounts, transactions, subscriptions, ingresos: recurringIncomes,
      deudas, fxRate, dias, conGastoCorriente: false,
    })
    const eventos: EventoLiquidez[] = p.eventos.filter((e) => e.tipo !== 'corriente')

    // Lo que te deben pagar los clientes de préstamos.
    if (disponibilidad === 'desbloqueado') {
      for (const pr of prestamos) {
        if (pr.archivado) continue
        const est = estadoPrestamo(pr, pagos, hoy)
        if (est.estado === 'saldado') continue
        if (est.modalidad === 'cuotas') {
          for (const c of est.plan) {
            if (c.estado === 'pagado' || c.vence < hoy || c.vence > hasta) continue
            const falta = c.valor - c.pagado
            if (falta > 0) eventos.push({ dia: c.vence, tipo: 'cobro', concepto: `${pr.cliente} · cuota ${c.numero}`, monto: falta, color: COLOR_EVENTO.cobro })
          }
        } else if (est.proximoCorte && est.proximoCorte <= hasta && est.pagoProximoCorte > 0) {
          eventos.push({ dia: est.proximoCorte, tipo: 'cobro', concepto: pr.cliente, monto: est.pagoProximoCorte, color: COLOR_EVENTO.cobro })
        }
      }
    }

    const mapa = new Map<string, EventoLiquidez[]>()
    for (const e of eventos) {
      if (e.dia < desde || e.dia > hasta) continue
      mapa.set(e.dia, [...(mapa.get(e.dia) ?? []), e])
    }
    return mapa
  }, [accounts, transactions, subscriptions, recurringIncomes, deudas, fxRate, prestamos, pagos, disponibilidad, hoy, desde, hasta])

  const celdas = useMemo(() => {
    const vacias = diaSemana(desde)
    const n = Number(hasta.slice(8, 10))
    return [
      ...Array.from({ length: vacias }, () => null),
      ...Array.from({ length: n }, (_, i) => sumarDias(desde, i)),
    ]
  }, [desde, hasta])

  const totales = useMemo(() => {
    let entra = 0, sale = 0
    for (const evs of porDia.values()) for (const e of evs) e.monto >= 0 ? (entra += e.monto) : (sale -= e.monto)
    return { entra, sale }
  }, [porDia])

  const seleccion = elegido && porDia.get(elegido)
  const mover = (d: number) => { haptic(6); setElegido(null); setDesplazamiento((x) => Math.min(MAX_MESES, Math.max(0, x + d))) }

  return (
    <section>
      <CardHeader title="Calendario de pagos" />
      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <button
            onClick={() => mover(-1)} disabled={desplazamiento === 0} aria-label="Mes anterior"
            className="press-icon p-1 text-label-secondary disabled:opacity-30"
          >
            <ChevronLeft size={18} />
          </button>
          <span className="text-[15px] font-semibold text-label">
            {MESES[mes - 1]}{anio !== anioHoy ? ` ${anio}` : ''}
          </span>
          <button
            onClick={() => mover(1)} disabled={desplazamiento >= MAX_MESES} aria-label="Mes siguiente"
            className="press-icon p-1 text-label-secondary disabled:opacity-30"
          >
            <ChevronRight size={18} />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-y-1 text-center">
          {SEMANA.map((d, i) => (
            <span key={i} className="pb-1 text-[11px] font-medium text-label-tertiary">{d}</span>
          ))}
          {celdas.map((dia, i) => {
            if (!dia) return <span key={`v${i}`} />
            const evs = porDia.get(dia) ?? []
            const pasado = dia < hoy
            const esHoy = dia === hoy
            const activo = elegido === dia
            const colores = [...new Set(evs.map((e) => e.color))].slice(0, 3)
            return (
              <button
                key={dia}
                disabled={!evs.length}
                onClick={() => { haptic(6); setElegido(activo ? null : dia) }}
                className={cn(
                  'mx-auto flex h-[40px] w-[40px] flex-col items-center justify-center rounded-xl',
                  activo ? 'bg-fill-2' : evs.length ? 'active:bg-fill-1' : '',
                )}
              >
                <span className={cn(
                  'tnum flex h-[22px] w-[22px] items-center justify-center rounded-full text-[13px]',
                  esHoy ? 'bg-accent-blue font-semibold text-white' : pasado ? 'text-label-tertiary' : 'text-label',
                )}>
                  {Number(dia.slice(8, 10))}
                </span>
                <span className="mt-0.5 flex h-[5px] gap-[3px]">
                  {colores.map((c) => <span key={c} className="h-[5px] w-[5px] rounded-full" style={{ backgroundColor: c }} />)}
                </span>
              </button>
            )
          })}
        </div>

        <AnimatePresence initial={false}>
          {seleccion && (
            <motion.div
              key={elegido}
              initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="overflow-hidden"
            >
              <div className="mt-3 border-t border-hairline pt-3">
                <p className="mb-1.5 text-[12px] font-medium capitalize text-label-tertiary">{formatDia(elegido!)}</p>
                <ul className="space-y-1.5">
                  {seleccion.map((e, i) => (
                    <li key={i} className="flex items-center gap-2.5">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: e.color }} />
                      <span className="min-w-0 flex-1 truncate text-[14px] text-label">{e.concepto}</span>
                      <span className={cn('tnum shrink-0 text-[14px] font-medium', e.monto >= 0 ? 'text-accent-green' : 'text-label')}>
                        {e.monto >= 0 ? '+' : '−'}{formatMoney(Math.abs(e.monto))}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {(totales.entra > 0 || totales.sale > 0) && (
          <div className="mt-3 grid grid-cols-2 gap-3 border-t border-hairline pt-3">
            <div>
              <div className="text-[12px] text-label-secondary">Entra</div>
              <div className="tnum text-[15px] font-semibold text-accent-green">{formatCompact(totales.entra)}</div>
            </div>
            <div>
              <div className="text-[12px] text-label-secondary">Sale</div>
              <div className="tnum text-[15px] font-semibold text-label">{formatCompact(totales.sale)}</div>
            </div>
          </div>
        )}
      </Card>
    </section>
  )
}
