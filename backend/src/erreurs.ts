import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { Refus } from './services/refus.ts'

/** Le format de toutes les erreurs renvoyées par l'API. */
export type ErreurApi = {
  code: string
  message: string
  /** Le message de chaque champ à corriger, quand la demande en a plusieurs. */
  champs?: Record<string, string>
}

/** Les refus absents de cette liste viennent d'une demande à corriger : 400. */
const STATUTS: Record<string, 404 | 409> = {
  AUCUNE_VENTE: 404,
  ANNULATION_FERMEE: 409,
  ANNULATION_IMPOSSIBLE: 409,
  COMMANDE_ANNULEE: 409,
  COMMANDE_INCONNUE: 404,
  COMMANDE_REMISE: 409,
  COMMANDES_FERMEES: 409,
  DATE_LIMITE_PASSEE: 409,
  PARTS_INSUFFISANTES: 409,
  SUPPRESSION_IMPOSSIBLE: 409,
  VENTE_DEJA_OUVERTE: 409,
  VENTE_INCONNUE: 404,
  VENTE_PAS_OUVERTE: 409,
}

export function routeInconnue(c: Context) {
  return c.json<ErreurApi>({ code: 'ROUTE_INCONNUE', message: "Cette adresse n'existe pas." }, 404)
}

/**
 * Les erreurs prévues gardent leur message. Les autres sont notées dans le
 * journal du serveur, et le client ne reçoit aucun détail technique.
 */
export function gererErreur(erreur: Error, c: Context) {
  if (erreur instanceof Refus) {
    const { code, message, champs } = erreur
    return c.json<ErreurApi>({ code, message, champs }, STATUTS[code] ?? 400)
  }
  if (erreur instanceof HTTPException) {
    return c.json<ErreurApi>({ code: 'REQUETE_REFUSEE', message: erreur.message }, erreur.status)
  }
  // Pas l'objet entier : PostgreSQL y joint la ligne refusée, avec le nom du client (R14).
  console.error(erreur.stack)
  return c.json<ErreurApi>(
    { code: 'ERREUR_INTERNE', message: 'Un problème est survenu. Réessayez dans un instant.' },
    500,
  )
}
