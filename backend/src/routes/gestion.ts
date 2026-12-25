import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'
import type { Base } from '../base/base.ts'
import type { ErreurApi } from '../erreurs.ts'
import { fermerSession, ouvrirSession, sessionValable } from '../services/session.ts'
import { gestionCommandes } from './gestion-commandes.ts'
import { gestionVentes } from './gestion-ventes.ts'

const COOKIE = 'session_gestion'

// La page ne peut pas lire le cookie, et un autre site ne peut pas le faire envoyer.
const OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'Strict',
  path: '/api/gestion',
} as const

const schema = z.object({ motDePasse: z.string().trim().min(1).max(200) })

export function gestion(base: Base, maintenant: () => Date, empreinteMotDePasse: string) {
  return (
    new Hono()
      .use(async (c, suite) => {
        c.header('Cache-Control', 'no-store')
        await suite()
      })
      .post('/connexion', async (c) => {
        if (!empreinteMotDePasse) {
          const message = "La gestion n'a pas encore de mot de passe sur le serveur."
          return c.json<ErreurApi>({ code: 'GESTION_FERMEE', message }, 403)
        }
        const corps = schema.safeParse(await c.req.json().catch(() => null))
        if (!corps.success) {
          const message = 'Indiquez le mot de passe.'
          return c.json<ErreurApi>({ code: 'DEMANDE_INVALIDE', message }, 400)
        }
        const instant = maintenant()
        const { motDePasse } = corps.data
        const session = await ouvrirSession(base, motDePasse, empreinteMotDePasse, instant)
        if (!session) {
          const message = "Ce mot de passe n'est pas le bon."
          return c.json<ErreurApi>({ code: 'MOT_DE_PASSE_INCORRECT', message }, 401)
        }
        // Une durée, pas une date : l'heure du téléphone peut être fausse.
        const maxAge = (session.expireLe.getTime() - instant.getTime()) / 1000
        setCookie(c, COOKIE, session.jeton, { ...OPTIONS, maxAge })
        return c.json({ connecte: true })
      })
      // Tout ce qui suit demande une session, même une route ajoutée plus tard (R14).
      .use(async (c, suite) => {
        const jeton = getCookie(c, COOKIE)
        if (!jeton || !(await sessionValable(base, jeton, empreinteMotDePasse, maintenant()))) {
          const message = 'Connectez-vous pour continuer.'
          return c.json<ErreurApi>({ code: 'CONNEXION_REQUISE', message }, 401)
        }
        return suite()
      })
      .route('/ventes', gestionVentes(base, maintenant))
      .route('/commandes', gestionCommandes(base))
      .get('/session', (c) => c.json({ connecte: true }))
      .post('/deconnexion', async (c) => {
        const jeton = getCookie(c, COOKIE)
        if (jeton) await fermerSession(base, jeton, empreinteMotDePasse)
        deleteCookie(c, COOKIE, OPTIONS)
        return c.json({ connecte: false })
      })
  )
}
