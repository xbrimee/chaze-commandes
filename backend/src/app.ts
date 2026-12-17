import { Hono } from 'hono'
import { gererErreur, routeInconnue } from './erreurs.ts'
import { sante } from './routes/sante.ts'

/**
 * L'application est séparée du serveur : les tests l'appellent directement,
 * sans ouvrir de port.
 */
export function creerApp() {
  const app = new Hono()

  app.route('/api/sante', sante)

  app.notFound(routeInconnue)
  app.onError(gererErreur)

  return app
}
