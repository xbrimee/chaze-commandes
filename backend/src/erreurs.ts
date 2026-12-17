import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'

/** Le format de toutes les erreurs renvoyées par l'API. */
export type ErreurApi = {
  code: string
  message: string
}

export function routeInconnue(c: Context) {
  return c.json<ErreurApi>({ code: 'ROUTE_INCONNUE', message: "Cette adresse n'existe pas." }, 404)
}

/**
 * Les erreurs prévues gardent leur message. Les autres sont notées dans le
 * journal du serveur, et le client ne reçoit aucun détail technique.
 */
export function gererErreur(erreur: Error, c: Context) {
  if (erreur instanceof HTTPException) {
    return c.json<ErreurApi>({ code: 'REQUETE_REFUSEE', message: erreur.message }, erreur.status)
  }
  console.error(erreur)
  return c.json<ErreurApi>(
    { code: 'ERREUR_INTERNE', message: 'Un problème est survenu. Réessayez dans un instant.' },
    500,
  )
}
