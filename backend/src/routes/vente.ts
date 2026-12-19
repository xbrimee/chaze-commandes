import { Hono } from 'hono'
import type { Base } from '../base/base.ts'
import type { ErreurApi } from '../erreurs.ts'
import { lireVenteEnCours } from '../services/vente.ts'

export function vente(base: Base, maintenant: () => Date) {
  return new Hono().get('/', async (c) => {
    const enCours = await lireVenteEnCours(base, maintenant())
    if (!enCours) {
      return c.json<ErreurApi>(
        { code: 'AUCUNE_VENTE', message: "Aucune vente n'est ouverte pour le moment." },
        404,
      )
    }
    return c.json(enCours)
  })
}
