'use client'

import { useMemo, useState } from 'react'
import { Check } from 'lucide-react'
import { CategoryIcon } from './category-icon'
import { Desplegable, GrupoDesplegable, normalizar } from './desplegable'
import { categoriasPara, categoriesByGroup, categoryById } from '@/lib/categories'
import { useFinance } from '@/lib/store'
import { cn, haptic } from '@/lib/utils'
import type { Category } from '@/lib/types'

/**
 * Selector de categoría: lista desplegable con buscador.
 *
 * Arriba van las más usadas —con cincuenta categorías, un orden fijo obliga a
 * buscar cada vez— y debajo todas, agrupadas como en el resto de la app.
 */
export function CategoryPicker({
  mode, value, onChange,
}: {
  mode: 'expense' | 'income'
  value: string
  onChange: (categoryId: string) => void
}) {
  const { transactions } = useFinance()
  const [abierto, setAbierto] = useState(false)
  const [q, setQ] = useState('')

  const categories = useMemo(() => categoriasPara(mode), [mode])

  const frecuentes = useMemo(() => {
    const usos = new Map<string, number>()
    transactions.filter((t) => t.type === mode).forEach((t) => usos.set(t.categoryId, (usos.get(t.categoryId) ?? 0) + 1))
    return [...categories]
      .filter((c) => usos.has(c.id))
      .sort((a, b) => (usos.get(b.id) ?? 0) - (usos.get(a.id) ?? 0))
      .slice(0, 5)
  }, [categories, transactions, mode])

  const grupos = useMemo(() => {
    const n = normalizar(q)
    return categoriesByGroup(mode)
      .map(([g, cats]) => [g, n ? cats.filter((c) => normalizar(c.name).includes(n) || normalizar(g).includes(n)) : cats] as const)
      .filter(([, cats]) => cats.length > 0)
  }, [mode, q])

  const actual = categoryById(value)

  const elegir = (id: string) => { haptic(6); onChange(id); setAbierto(false); setQ('') }

  const fila = (cat: Category) => {
    const activa = cat.id === value
    return (
      <button
        type="button"
        key={cat.id}
        onClick={() => elegir(cat.id)}
        className={cn(
          'flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors',
          activa ? 'bg-fill-3' : 'active:bg-fill-2',
        )}
      >
        <CategoryIcon icon={cat.icon} color={cat.color} size="xs" />
        <span className="min-w-0 flex-1 truncate text-[15px] text-label">{cat.name}</span>
        {activa && <Check size={16} className="shrink-0 text-accent-blue" />}
      </button>
    )
  }

  return (
    <Desplegable
      abierto={abierto}
      onToggle={() => setAbierto((o) => !o)}
      buscar={q}
      onBuscar={setQ}
      placeholderBuscar="Buscar categoría"
      cabecera={
        <>
          <CategoryIcon icon={actual.icon} color={actual.color} size="sm" />
          <span className="min-w-0 flex-1 truncate text-left text-[16px] font-medium text-label">{actual.name}</span>
        </>
      }
    >
      {!q && frecuentes.length > 0 && (
        <GrupoDesplegable titulo="Más usadas">{frecuentes.map(fila)}</GrupoDesplegable>
      )}
      {grupos.map(([grupo, cats]) => (
        <GrupoDesplegable key={grupo} titulo={grupo}>{cats.map(fila)}</GrupoDesplegable>
      ))}
      {!grupos.length && (
        <p className="px-2 py-6 text-center text-[13px] text-label-secondary">Sin resultados</p>
      )}
    </Desplegable>
  )
}
