import { Hono } from 'hono'
import { z } from 'zod'
import type { Base } from '../base/base.ts'
import { lireCommande } from '../depots/commande.ts'
import type { ErreurApi } from '../erreurs.ts'
import { enregistrerCommande } from '../services/commande.ts'
import { lireDemande } from '../services/demande.ts'

export function commandes(base: Base, maintenant: () => Date) {
  return new Hono()
    .post('/', async (c) => {
      // Un corps qui n'est pas du JSON est refusé comme une demande vide.
      const corps: unknown = await c.req.json().catch(() => null)
      const commande = await enregistrerCommande(base, lireDemande(corps), maintenant())
      return c.json(commande, 201)
    })
    .get('/:jeton', async (c) => {
      // Un jeton mal formé n'atteint pas la base : il ne peut désigner aucune commande.
      const jeton = z.uuid().safeParse(c.req.param('jeton'))
      const commande = jeton.success ? await lireCommande(base, jeton.data) : null
      if (!commande) {
        return c.json<ErreurApi>(
          { code: 'COMMANDE_INCONNUE', message: "Cette commande n'existe pas. Vérifiez le lien." },
          404,
        )
      }
      // L'état de la commande change : le navigateur la redemande à chaque fois.
      c.header('Cache-Control', 'no-store')
      return c.json(commande)
    })
}
