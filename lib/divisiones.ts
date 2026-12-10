import type { Transaction } from './types'

/*
 * Gastos divididos: un tiquete del supermercado que es mitad mercado y mitad
 * aseo. El movimiento sigue siendo uno —el saldo sale de `amount`—, y solo los
 * informes lo ven partido, cada trozo en su categoría.
 */

export const estaDividido = (t: Pick<Transaction, 'splits'>) => Boolean(t.splits && t.splits.length > 1)

/**
 * Los movimientos con cada gasto dividido convertido en uno por trozo.
 *
 * Si el gasto ya llega reducido por un reembolso, los trozos se escalan en la
 * misma proporción para que sigan sumando lo que queda.
 */
export function expandirDivisiones(txs: Transaction[], originales?: Map<string, number>): Transaction[] {
  if (!txs.some(estaDividido)) return txs
  const fuera: Transaction[] = []
  for (const t of txs) {
    if (!estaDividido(t)) { fuera.push(t); continue }
    const suma = t.splits!.reduce((s, p) => s + p.amount, 0) || originales?.get(t.id) || t.amount
    const factor = suma ? t.amount / suma : 1
    t.splits!.forEach((p, i) => {
      if (p.amount <= 0) return
      fuera.push({ ...t, id: `${t.id}#${i}`, categoryId: p.categoryId, amount: p.amount * factor, splits: undefined })
    })
  }
  return fuera
}
