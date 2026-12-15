'use client'

import Link from 'next/link'
import { ChevronRight, Repeat } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { ServiceBadge } from './service-badge'
import { cuandoCobra } from '@/lib/suscripciones'
import { formatMoney } from '@/lib/format'
import { useSuscripciones, useSuscripcionesResumen } from '@/lib/store'
import { cn } from '@/lib/utils'

/** Cuántos logotipos caben en la baraja antes de resumir el resto en «+N». */
const LOGOS = 3

/**
 * La puerta a las suscripciones desde otras pantallas.
 *
 * En el móvil la barra de abajo ya va llena —seis destinos y el botón de
 * captura—, y meter un séptimo dejaría las etiquetas en un tamaño que no se
 * lee. Así que las suscripciones se alcanzan desde donde se las busca: arriba
 * del todo en Gastos, que es de lo que son, y en el resumen, que es donde se
 * aterriza.
 *
 * **Se enseña siempre, también sin ninguna suscripción registrada.** Antes se
 * escondía cuando la lista estaba vacía, y eso dejaba la función entera
 * inalcanzable en el teléfono: no se puede anotar la primera si la única puerta
 * aparece cuando ya hay una. El vacío es justo cuando más falta hace la puerta,
 * porque es cuando nadie sabe que la pantalla existe.
 *
 * **Dos pisos, no tres columnas.** El próximo cobro iba a la derecha del
 * título, en una columna sin ancho máximo: con un nombre largo («Virgin
 * Mobile») empujaba al título hasta encimarlo y el total quedaba en «$ 131.447
 * al…». Ahora va en su propia fila debajo, a todo el ancho de la tarjeta, como
 * lo enseñan las apps de suscripciones de referencia: arriba qué es y cuánto
 * suma, abajo lo siguiente que se cobra. Cada texto tiene su carril y, si no
 * cabe, se corta él solo con puntos suspensivos sin pisar al vecino.
 */
export function SubscriptionsTeaser({ className }: { className?: string }) {
  const items = useSuscripciones()
  const { mensual, cuantas } = useSuscripcionesResumen()

  const activas = items.filter((i) => !i.sub.cancelled)
  const proximo = activas.find((i) => !i.cobraHoy) ?? activas[0]
  const deHoy = activas.filter((i) => i.cobraHoy).length
  const vacio = !activas.length

  return (
    <Link href="/suscripciones" className={cn('block', className)}>
      <Card
        className={cn(
          'press-soft p-4',
          // Sin nada registrado se pinta como lo que es: una invitación. Con la
          // lista llena ya no hace falta llamar la atención, los logotipos de
          // las marcas la llaman solos.
          vacio && 'border border-accent-blue/25 bg-accent-blue/[0.07]',
        )}
      >
        <div className="flex items-center gap-3">
          <span className="flex shrink-0 items-center">
            {vacio ? (
              <span className="flex h-11 w-11 items-center justify-center rounded-[13px] bg-accent-blue/15 text-accent-blue">
                <Repeat size={20} strokeWidth={2.4} />
              </span>
            ) : (
              <>
                {/* Las marcas, solapadas como en su pantalla: es lo que hace
                    reconocible el destino antes de leer el rótulo. Tres como
                    mucho y el resto en una ficha «+N», para que la baraja tenga
                    siempre el mismo ancho y no le robe sitio al título. */}
                {activas.slice(0, LOGOS).map((i, n) => (
                  <ServiceBadge
                    key={i.sub.id}
                    sub={i.sub}
                    size="sm"
                    className={cn(
                      'ring-2 ring-ink-card', n > 0 && '-ml-2.5',
                      // En los teléfonos más estrechos, dos y no tres: el
                      // tercero le quitaba al título justo lo que le faltaba.
                      n === LOGOS - 1 && 'hidden min-[360px]:flex',
                    )}
                    // La primera arriba, como una baraja recogida hacia la derecha.
                    style={{ zIndex: LOGOS + 1 - n }}
                  />
                ))}
                <Resto n={activas.length - (LOGOS - 1)} className="min-[360px]:hidden" />
                <Resto n={activas.length - LOGOS} className="hidden min-[360px]:flex" />
              </>
            )}
          </span>

          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold leading-tight text-label">
              Suscripciones
            </span>
            {vacio ? (
              <span className="mt-0.5 block text-[12px] leading-snug text-label-secondary">
                Anota lo que se te cobra solo y mira cuánto suma al año
              </span>
            ) : (
              <span className="tnum mt-1 block truncate text-[13px] leading-tight text-label-secondary">
                <span className="font-medium text-label">{formatMoney(Math.round(mensual))}</span>
                {' '}al mes
                {cuantas > 0 && (
                  <span className="hidden text-label-tertiary min-[400px]:inline">
                    {` · ${cuantas} ${cuantas === 1 ? 'activa' : 'activas'}`}
                  </span>
                )}
              </span>
            )}
          </span>

          {vacio && <span className="shrink-0 text-[13px] font-semibold text-accent-blue">Abrir</span>}
          <ChevronRight size={16} className="shrink-0 text-label-tertiary" />
        </div>

        {/* ---- El próximo cobro, en su propia fila --------------------------- */}
        {!vacio && (deHoy > 0 || proximo) && (
          <div className="mt-3 flex items-center gap-2.5 border-t border-hairline pt-3">
            {deHoy > 0 ? (
              <>
                <span className="h-2 w-2 shrink-0 rounded-full bg-accent-orange" />
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-accent-orange">
                  {deHoy === 1 ? 'Una se cobra hoy' : `${deHoy} se cobran hoy`}
                </span>
              </>
            ) : proximo ? (
              <>
                <ServiceBadge sub={proximo.sub} size="xs" />
                <span className="min-w-0 flex-1 truncate text-[13px] text-label">
                  <span className="hidden text-label-tertiary min-[360px]:inline">Próximo · </span>
                  <span className="font-medium">{proximo.sub.name}</span>
                </span>
                <span className="tnum shrink-0 text-[12px] text-label-secondary">
                  {/* El importe cede primero: el cuándo es lo que se viene a mirar. */}
                  <span className="hidden min-[385px]:inline">
                    {formatMoney(Math.round(proximo.sub.amount), proximo.sub.currency)}
                    <span className="text-label-tertiary">{' · '}</span>
                  </span>
                  <span className="text-label-tertiary">
                    {cuandoCobra(proximo.cobro).replace('Cobra el ', '')}
                  </span>
                </span>
              </>
            ) : null}
          </div>
        )}
      </Card>
    </Link>
  )
}

/** La ficha «+N» que cierra la baraja con las marcas que no caben. */
function Resto({ n, className }: { n: number; className?: string }) {
  if (n <= 0) return null
  return (
    <span
      aria-hidden
      className={cn(
        'tnum -ml-2.5 flex h-9 min-w-9 shrink-0 items-center justify-center rounded-[11px] bg-fill-3 px-1.5',
        'text-[12px] font-semibold text-label-secondary ring-2 ring-ink-card',
        className,
      )}
    >
      +{n}
    </span>
  )
}
