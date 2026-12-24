import { Hono } from 'hono'
import type { Base } from './base/base.ts'
import { gererErreur, routeInconnue } from './erreurs.ts'
import { commandes } from './routes/commandes.ts'
import { gestion } from './routes/gestion.ts'
import { sante } from './routes/sante.ts'
import { vente } from './routes/vente.ts'

type Options = {
  base: Base
  /** L'heure vient d'ici, pour que les tests puissent la choisir (D06). */
  maintenant?: () => Date
  /** Sans elle, la gestion refuse toute connexion (D15). */
  empreinteMotDePasse?: string
}

/**
 * L'application est séparée du serveur : les tests l'appellent directement,
 * sans ouvrir de port.
 */
export function creerApp({
  base,
  maintenant = () => new Date(),
  empreinteMotDePasse = '',
}: Options) {
  const app = new Hono()

  app.route('/api/sante', sante)
  app.route('/api/vente', vente(base, maintenant))
  app.route('/api/commandes', commandes(base, maintenant))
  app.route('/api/gestion', gestion(base, maintenant, empreinteMotDePasse))

  app.notFound(routeInconnue)
  app.onError(gererErreur)

  return app
}
