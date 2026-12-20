import { Hono } from 'hono'
import type { Base } from '../base/base.ts'
import { enregistrerCommande } from '../services/commande.ts'
import { lireDemande } from '../services/demande.ts'

export function commandes(base: Base, maintenant: () => Date) {
  return new Hono().post('/', async (c) => {
    // Un corps qui n'est pas du JSON est refusé comme une demande vide.
    const corps: unknown = await c.req.json().catch(() => null)
    const commande = await enregistrerCommande(base, lireDemande(corps), maintenant())
    return c.json(commande, 201)
  })
}
