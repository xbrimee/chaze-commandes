import { Hono } from 'hono'
import type { Base } from '../base/base.ts'
import { preparerVente } from '../services/gestion-ventes.ts'

/** Sous `/api/gestion/`, qui vérifie la session avant (R14). */
export function gestionVentes(base: Base, maintenant: () => Date) {
  return new Hono().post('/', async (c) => {
    // Un corps qui n'est pas du JSON est refusé comme une demande vide.
    const corps: unknown = await c.req.json().catch(() => null)
    return c.json({ id: await preparerVente(base, corps, maintenant()) }, 201)
  })
}
