import { Hono, type Context } from 'hono'
import type { Base } from '../base/base.ts'
import { fermerVente, lireVentes, ouvrirVente, retirerVente } from '../services/etat-vente.ts'
import { preparerVente } from '../services/gestion-ventes.ts'

/** Un numéro abîmé donne NaN, qui ne désigne aucune vente. */
const lireId = (c: Context) => Number(c.req.param('id'))

/** Sous `/api/gestion/`, qui vérifie la session avant (R14). Une action renvoie la liste à jour. */
export function gestionVentes(base: Base, maintenant: () => Date) {
  return new Hono()
    .get('/', async (c) => c.json(await lireVentes(base, maintenant())))
    .post('/', async (c) => {
      // Un corps qui n'est pas du JSON est refusé comme une demande vide.
      const corps: unknown = await c.req.json().catch(() => null)
      return c.json({ id: await preparerVente(base, corps, maintenant()) }, 201)
    })
    .post('/:id/ouverture', async (c) => c.json(await ouvrirVente(base, lireId(c), maintenant())))
    .post('/:id/fermeture', async (c) => c.json(await fermerVente(base, lireId(c), maintenant())))
    .delete('/:id', async (c) => c.json(await retirerVente(base, lireId(c), maintenant())))
}
