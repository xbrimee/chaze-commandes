import type { Base, Connexion } from '../base/base.ts'
import {
  changerEtatCommande,
  listerCommandes,
  verrouillerParNumero,
  type CommandeAAnnuler,
} from '../depots/commande.ts'
import { venteExiste } from '../depots/vente.ts'
import { Refus } from './refus.ts'

/** Les commandes d'une vente, avec les données des clients : pour la gestion seulement (R14). */
export async function lireCommandes(connexion: Connexion, venteId: number) {
  if (!(await venteExiste(connexion, venteId))) {
    throw new Refus('VENTE_INCONNUE', "Cette vente n'existe pas, ou plus.")
  }
  return listerCommandes(connexion, venteId)
}

/** Le client a son plat. Il ne peut plus annuler (R19). */
export const marquerRemise = (base: Base, id: number) => changer(base, id, 'remise')

/** Corrige un appui par erreur : la commande est de nouveau à remettre. */
export const remettreEnAttente = (base: Base, id: number) => changer(base, id, 'enregistree')

const changer = (base: Base, id: number, etat: 'enregistree' | 'remise') =>
  agirSurCommande(base, id, async (connexion, commande) => {
    if (commande.etat === 'annulee') {
      throw new Refus('COMMANDE_ANNULEE', 'Cette commande a été annulée.')
    }
    await changerEtatCommande(connexion, id, etat)
  })

type Action = (
  connexion: Connexion,
  commande: Pick<CommandeAAnnuler, 'etat' | 'venteId'>,
) => Promise<void>

/**
 * La commande reste verrouillée jusqu'à la fin : de deux gestes au même instant,
 * le deuxième voit le premier (R12). Renvoie les commandes de la vente à jour.
 */
export async function agirSurCommande(base: Base, id: number, agir: Action) {
  return base.transaction(async (connexion) => {
    const commande = await verrouillerParNumero(connexion, id)
    if (!commande) throw new Refus('COMMANDE_INCONNUE', "Cette commande n'existe pas.")
    await agir(connexion, commande)
    return lireCommandes(connexion, commande.venteId)
  })
}
