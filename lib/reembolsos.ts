import type { Transaction } from './types'

/*
 * Reembolsos: lo que un amigo te devuelve de un gasto que pagaste por él.
 *
 * Pagaste la cena entera con la tarjeta y al día siguiente tu amigo te pasa su
 * mitad por Nequi. Ese dinero entra en una cuenta —el saldo tiene que subir—,
 * pero no es un ingreso: no ganaste nada, solo se deshizo una parte del gasto.
 * Anotarlo como ingreso inflaba lo que «ganaste» en el mes y dejaba el gasto
 * en restaurantes como si te hubieras comido las dos cenas.
 *
 * Se guarda como un movimiento de entrada (`type: 'income'`) con
 * `reembolsoDe` apuntando al gasto. Que sea de entrada es lo que hace que el
 * saldo de la cuenta y el patrimonio cuadren solos, sin tocar las decenas de
 * sitios que suman movimientos. Lo que cambia es cómo se cuenta en los
 * informes: ahí no suma a ingresos y lo que vale se resta del gasto original,
 * en su categoría y en su fecha. Eso es `netearReembolsos`.
 */

export const esReembolso = (t: Pick<Transaction, 'type' | 'reembolsoDe'>) =>
  t.type === 'income' && Boolean(t.reembolsoDe)

/**
 * El valor de un reembolso expresado en la moneda del gasto que devuelve.
 *
 * Casi siempre es la misma; si el gasto fue en dólares y el amigo devuelve en
 * pesos (o al revés), se convierte con la tasa que se guardó en el movimiento
 * en dólares y, a falta de ella, con la de hoy.
 */
function enMonedaDe(r: Transaction, gasto: Transaction, fxHoy = 0): number {
  const de = r.currency ?? 'COP'
  const a = gasto.currency ?? 'COP'
  if (de === a) return r.amount
  const tasa = (de === 'USD' ? r.fxRate : gasto.fxRate) || fxHoy
  if (!tasa) return r.amount
  return de === 'USD' ? r.amount * tasa : r.amount / tasa
}

/** Cuánto se ha devuelto ya de cada gasto, en la moneda del gasto. */
export function reembolsadoPorGasto(txs: Transaction[], fxHoy = 0): Map<string, number> {
  const porId = new Map(txs.map((t) => [t.id, t]))
  const mapa = new Map<string, number>()
  for (const t of txs) {
    if (!esReembolso(t)) continue
    const gasto = porId.get(t.reembolsoDe!)
    if (!gasto) continue
    mapa.set(gasto.id, (mapa.get(gasto.id) ?? 0) + enMonedaDe(t, gasto, fxHoy))
  }
  return mapa
}

/** Los reembolsos que cuelgan de un gasto, del más reciente al más antiguo. */
export function reembolsosDe(txs: Transaction[], gastoId: string): Transaction[] {
  return txs
    .filter((t) => esReembolso(t) && t.reembolsoDe === gastoId)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
}

/**
 * Los movimientos tal y como los tienen que ver los informes.
 *
 * Quita los reembolsos —no son ingresos— y le resta a cada gasto lo que ya te
 * devolvieron. Un gasto devuelto entero desaparece: no gastaste nada. Nunca
 * baja de cero, aunque por error se anote que devolvieron más de lo que costó.
 *
 * Solo para sumar gastos e ingresos. Los saldos se calculan con los
 * movimientos de verdad: ahí el reembolso es dinero que entró y tiene que
 * contar.
 */
export function netearReembolsos(txs: Transaction[], fxHoy = 0): Transaction[] {
  if (!txs.some(esReembolso)) return txs
  const devuelto = reembolsadoPorGasto(txs, fxHoy)
  const fuera: Transaction[] = []
  for (const t of txs) {
    if (esReembolso(t)) continue
    const menos = t.type === 'expense' ? devuelto.get(t.id) : undefined
    if (!menos) { fuera.push(t); continue }
    const queda = Math.max(0, t.amount - menos)
    if (queda > 0) fuera.push({ ...t, amount: queda })
  }
  return fuera
}
