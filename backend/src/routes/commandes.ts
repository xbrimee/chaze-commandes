import { Hono, type Context } from 'hono'
import { z } from 'zod'
import type { Base } from '../base/base.ts'
import { lireCommande } from '../depots/commande.ts'
import type { ErreurApi } from '../erreurs.ts'
import { annulerCommande } from '../services/annulation.ts'
import { enregistrerCommande } from '../services/commande.ts'
import { lireDemande } from '../services/demande.ts'

// Un jeton mal formé n'atteint pas la base : il ne peut désigner aucune commande.
const lireJeton = (c: Context) => z.uuid().safeParse(c.req.param('jeton'))

const commandeInconnue = (c: Context) =>
  c.json<ErreurApi>(
    { code: 'COMMANDE_INCONNUE', message: "Cette commande n'existe pas. Vérifiez le lien." },
    404,
  )

export function commandes(base: Base, maintenant: () => Date) {
  return new Hono()
    .post('/', async (c) => {
      // Un corps qui n'est pas du JSON est refusé comme une demande vide.
      const corps: unknown = await c.req.json().catch(() => null)
      const commande = await enregistrerCommande(base, lireDemande(corps), maintenant())
      return c.json(commande, 201)
    })
    .get('/:jeton', async (c) => {
      const jeton = lireJeton(c)
      const commande = jeton.success ? await lireCommande(base, jeton.data, maintenant()) : null
      if (!commande) return commandeInconnue(c)
      // L'état de la commande change : le navigateur la redemande à chaque fois.
      c.header('Cache-Control', 'no-store')
      return c.json(commande)
    })
    .post('/:jeton/annulation', async (c) => {
      const jeton = lireJeton(c)
      const commande = jeton.success ? await annulerCommande(base, jeton.data, maintenant()) : null
      if (!commande) return commandeInconnue(c)
      c.header('Cache-Control', 'no-store')
      return c.json(commande)
    })
}
