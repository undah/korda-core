// src/features/budget/hooks/paginas.ts — Supabase gives at most 1000 rows per request; a busy
// household has more transactions than that in a few months. This reads every page.
const PAGINA = 1000;
const MAX_PAGINAS = 30;

/** Every row a query gives, a page at a time. `bouw` must order on something stable. */
export async function allePaginas<T>(
  bouw: () => { range: (van: number, tot: number) => PromiseLike<{ data: T[] | null; error: unknown }> },
): Promise<T[]> {
  const alles: T[] = [];
  for (let p = 0; p < MAX_PAGINAS; p++) {
    const { data, error } = await bouw().range(p * PAGINA, (p + 1) * PAGINA - 1);
    if (error) throw error;
    alles.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGINA) break;
  }
  return alles;
}
