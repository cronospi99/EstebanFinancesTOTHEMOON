-- Factura electrónica, gastos divididos y arrastre de presupuesto.
--
-- · transactions.e_invoice: se marcó al registrar que el gasto tiene factura
--   electrónica (la que cuenta para la declaración de renta).
-- · transactions.splits: reparto de un gasto entre varias categorías,
--   [{ "categoryId": "food", "amount": 30000 }, ...]. Vacío = una sola.
-- · budgets.rollover: lo que sobró o faltó el mes anterior pasa al siguiente.

alter table public.transactions add column if not exists e_invoice boolean not null default false;
alter table public.transactions add column if not exists splits jsonb;
alter table public.budgets add column if not exists rollover boolean not null default false;
