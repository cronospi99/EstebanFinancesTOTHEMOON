'use client'

import { useMemo, useState } from 'react'
import { Check, Minus } from 'lucide-react'
import { InstitutionBadge } from './institution-badge'
import { Desplegable } from './desplegable'
import { formatMoney } from '@/lib/format'
import { accountTotal, useFinance } from '@/lib/store'
import { cn, haptic } from '@/lib/utils'
import type { Account } from '@/lib/types'

/**
 * ¿Se puede gastar desde esta cuenta?
 *
 * Con saldo positivo, sí. Una tarjeta de crédito casi nunca lo tiene —su saldo
 * es lo que se debe— y sin embargo es de donde más se gasta: lo que decide ahí
 * es el cupo que queda. Sin cupo declarado se deja pasar, porque no saber no
 * es lo mismo que no poder.
 */
function puedeGastar(a: Account): boolean {
  if (a.type === 'credit') {
    if (!a.creditLimit) return true
    return a.creditLimit - Math.abs(Math.min(a.balance, 0)) > 0
  }
  return accountTotal(a) > 0
}

/**
 * Medio de pago: la cuenta y, dentro de ella, el bolsillo, en una lista
 * desplegable. Cada cuenta enseña su saldo y debajo sus bolsillos, así que se
 * elige de un toque sin una segunda tira para el bolsillo.
 *
 * Elegir cuenta limpia el bolsillo en la misma llamada. El bolsillo pertenece
 * a su cuenta, así que arrastrarlo a otra dejaría el movimiento apuntando a un
 * bolsillo inexistente y el saldo se descuadraría en silencio.
 */
export function AccountPicker({
  accountId, pocketId, onChange, soloConSaldo = false, sinBolsillos = false, opcional,
}: {
  accountId: string
  pocketId?: string
  onChange: (accountId: string, pocketId?: string) => void
  /**
   * Esconde las cuentas de las que no se puede gastar.
   *
   * Al registrar un gasto, ofrecer las cuentas vacías es ruido: son las que
   * nunca se eligen y empujan a la derecha a las que sí. En un ingreso no
   * aplica —el dinero puede entrar en una cuenta a cero, que es justo cuando
   * más falta hace registrarlo— así que lo decide quien llama.
   */
  soloConSaldo?: boolean
  /**
   * Solo cuentas, sin sus bolsillos: para lo que se apunta a una cuenta y no a
   * un bolsillo, como el medio de pago de una suscripción.
   */
  sinBolsillos?: boolean
  /**
   * Si se pasa, el campo admite quedarse vacío: la lista abre con una fila con
   * este texto que quita lo elegido.
   */
  opcional?: string
}) {
  const { accounts } = useFinance()
  const [verTodas, setVerTodas] = useState(false)
  const [abierto, setAbierto] = useState(false)

  const visibles = useMemo(() => {
    if (!soloConSaldo || verTodas) return accounts
    // La seleccionada nunca se esconde: quitarla de debajo dejaría el
    // formulario apuntando a una cuenta que no se ve.
    const conSaldo = accounts.filter((a) => a.id === accountId || puedeGastar(a))
    // Y si ninguna tiene saldo, se enseñan todas: quedarse sin opciones es
    // peor que enseñar una cuenta vacía.
    return conSaldo.length ? conSaldo : accounts
  }, [accounts, accountId, soloConSaldo, verTodas])

  const escondidas = accounts.length - visibles.length
  const cuenta = accounts.find((a) => a.id === accountId)
  const bolsillo = pocketId ? (cuenta?.pockets ?? []).find((p) => p.id === pocketId) : undefined

  const elegir = (c: string, b?: string) => { haptic(6); onChange(c, b); setAbierto(false) }

  return (
    <div className="mb-3">
      <Desplegable
        abierto={abierto}
        onToggle={() => setAbierto((o) => !o)}
        cabecera={
          cuenta ? (
            <>
              <InstitutionBadge institution={cuenta.institution} color={cuenta.color} size="sm" />
              <span className="min-w-0 flex-1 truncate text-left text-[16px] font-medium text-label">
                {cuenta.name}
                {bolsillo && <span className="text-label-secondary"> · {bolsillo.name}</span>}
              </span>
              {cuenta.currency === 'USD' && <span className="text-[11px] text-label-tertiary">USD</span>}
            </>
          ) : (
            <span className="text-[16px] text-label-tertiary">{opcional ?? 'Elegir cuenta'}</span>
          )
        }
      >
        {opcional && (
          <button
            type="button"
            onClick={() => elegir('', undefined)}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors',
              !accountId ? 'bg-fill-3' : 'active:bg-fill-2',
            )}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border border-dashed border-hairline text-label-tertiary">
              <Minus size={14} />
            </span>
            <span className="min-w-0 flex-1 truncate text-[15px] text-label-secondary">{opcional}</span>
            {!accountId && <Check size={16} className="shrink-0 text-accent-blue" />}
          </button>
        )}
        {visibles.map((acc) => {
          const activa = acc.id === accountId && !pocketId
          const bolsillos = sinBolsillos ? [] : (acc.pockets ?? [])
          return (
            <div key={acc.id}>
              <button
                type="button"
                onClick={() => elegir(acc.id, undefined)}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors',
                  activa ? 'bg-fill-3' : 'active:bg-fill-2',
                )}
              >
                <InstitutionBadge institution={acc.institution} color={acc.color} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] text-label">{acc.name}</span>
                  {/* Con bolsillos, la fila de la cuenta es su saldo general. */}
                  {bolsillos.length > 0 && (
                    <span className="block text-[11px] text-label-tertiary">Saldo general</span>
                  )}
                </span>
                <span className="tnum shrink-0 text-[13px] text-label-secondary">
                  {formatMoney(bolsillos.length ? acc.balance : accountTotal(acc), acc.currency)}
                </span>
                {activa && <Check size={16} className="shrink-0 text-accent-blue" />}
              </button>
              {bolsillos.map((p) => {
                const elegido = acc.id === accountId && pocketId === p.id
                return (
                  <button
                    type="button"
                    key={p.id}
                    onClick={() => elegir(acc.id, p.id)}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-lg py-1.5 pl-10 pr-2 text-left transition-colors',
                      elegido ? 'bg-fill-3' : 'active:bg-fill-2',
                    )}
                  >
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: p.color ?? '#98989F' }} />
                    <span className="min-w-0 flex-1 truncate text-[14px] text-label">{p.name}</span>
                    <span className="tnum shrink-0 text-[12px] text-label-tertiary">
                      {formatMoney(p.balance, acc.currency)}
                    </span>
                    {elegido && <Check size={15} className="shrink-0 text-accent-blue" />}
                  </button>
                )
              })}
            </div>
          )
        })}
        {/* Nada queda inalcanzable: si se escondió alguna, se puede pedir. */}
        {escondidas > 0 && (
          <button
            type="button"
            onClick={() => { haptic(6); setVerTodas(true) }}
            className="press mt-1 w-full rounded-lg border border-dashed border-hairline px-3 py-2 text-[13px] font-medium text-label-tertiary"
          >
            Ver {escondidas} más (sin saldo)
          </button>
        )}
        {!accounts.length && (
          <p className="px-2 py-6 text-center text-[13px] text-label-secondary">Todavía no hay cuentas.</p>
        )}
      </Desplegable>
    </div>
  )
}
