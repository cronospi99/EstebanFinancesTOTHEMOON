-- ===========================================================================
--  Reembolsos: lo que te devuelven de un gasto que pagaste por otro
-- ===========================================================================
--  Pagaste la cuenta entera y un amigo te devuelve su parte. Ese dinero entra
--  en una cuenta, pero no es un ingreso: es una parte del gasto que se
--  deshace. Se guarda como un movimiento de entrada que dice de qué gasto es,
--  y la app lo descuenta de ese gasto en los informes en vez de contarlo como
--  ingreso.
--
--  Si se borra el gasto, se borran con él sus reembolsos: sin el gasto, un
--  reembolso suelto pasaría a contar como un ingreso que nunca existió. La app
--  hace lo mismo en el saldo al borrar.
-- ===========================================================================

alter table public.transactions
  add column if not exists refund_of_id uuid
    references public.transactions (id) on delete cascade;

create index if not exists transactions_refund_of_idx
  on public.transactions (refund_of_id)
  where refund_of_id is not null;

notify pgrst, 'reload schema';
