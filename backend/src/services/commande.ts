import type { Base } from '../base/base.ts'
import { ajouterCommande, trouverCommande, type Commande } from '../depots/commande.ts'
import {
  reserverParts,
  trouverVenteOuverte,
  type Formule,
  type Livraison,
  type VenteOuverte,
} from '../depots/vente.ts'
import { Refus } from './refus.ts'

// Bien plus que le stock d'une vente. Au-delà, un total pourrait devenir inexact.
const QUANTITE_MAX = 1000

export type LigneDemandee = { formuleId: number; quantite: number }

/** Une règle de gestion refuse la commande. Le message peut être montré au client. */
export class CommandeRefusee extends Refus {}

/**
 * Calcule le total avec les prix et les frais enregistrés (R09). `formules`
 * contient seulement celles de la vente : une formule d'une autre vente est
 * inconnue. `livraison` est celle de la vente, ou null pour un retrait.
 */
export function calculerCommande(
  demande: LigneDemandee[],
  formules: Formule[],
  livraison: Livraison | null,
) {
  if (demande.length === 0) {
    throw new CommandeRefusee('COMMANDE_VIDE', 'Choisissez au moins une part.')
  }
  const dejaVues = new Set<number>()

  const lignes = demande.map(({ formuleId, quantite }) => {
    if (!Number.isInteger(quantite) || quantite < 1 || quantite > QUANTITE_MAX) {
      throw new CommandeRefusee(
        'QUANTITE_INVALIDE',
        `Le nombre de parts doit être un nombre entier, entre 1 et ${QUANTITE_MAX}.`,
      )
    }
    if (dejaVues.has(formuleId)) {
      throw new CommandeRefusee('FORMULE_EN_DOUBLE', 'La même formule est envoyée deux fois.')
    }
    dejaVues.add(formuleId)

    const formule = formules.find(({ id }) => id === formuleId)
    if (!formule) {
      throw new CommandeRefusee('FORMULE_INCONNUE', "Cette formule n'est pas proposée à cette vente.")
    }
    return { formuleId, quantite, prixUnitaireXpf: formule.prixXpf }
  })

  const parts = lignes.reduce((total, { quantite }) => total + quantite, 0)
  const fraisLivraisonXpf = calculerFrais(parts, livraison)
  const totalXpf = lignes.reduce(
    (total, ligne) => total + ligne.quantite * ligne.prixUnitaireXpf,
    fraisLivraisonXpf,
  )
  return { lignes, fraisLivraisonXpf, totalXpf }
}

/** R11 : un retrait est gratuit, une livraison est offerte à partir du nombre de parts prévu. */
function calculerFrais(parts: number, livraison: Livraison | null) {
  if (!livraison) return 0
  const offerte = livraison.offerteDes !== null && parts >= livraison.offerteDes
  return offerte ? 0 : livraison.fraisXpf
}

export type DemandeCommande = Pick<
  Commande,
  'cleEnvoi' | 'nomClient' | 'telephone' | 'remise' | 'lieuDepose'
> & { lignes: LigneDemandee[] }

/**
 * Enregistre la commande et réserve les parts dans une seule transaction :
 * un refus ou une erreur annule tout (R07). Un envoi déjà reçu retrouve sa
 * commande, même si la vente est fermée ou épuisée depuis (R17).
 */
export async function enregistrerCommande(base: Base, demande: DemandeCommande, maintenant: Date) {
  return base.transaction(async (connexion) => {
    const dejaEnregistree = await trouverCommande(connexion, demande.cleEnvoi)
    if (dejaEnregistree) return dejaEnregistree

    if (demande.remise !== 'maroe' && !demande.lieuDepose?.trim()) {
      throw new CommandeRefusee('LIEU_MANQUANT', 'Précisez où déposer votre commande.')
    }
    const vente = await trouverVenteOuverte(connexion)
    if (!vente) throw expliquerRefus(null, maintenant)

    const livraison = demande.remise === 'maroe' ? null : vente.livraison
    const commande = calculerCommande(demande.lignes, vente.formules, livraison)
    const parts = commande.lignes.reduce((total, { quantite }) => total + quantite, 0)

    // Avant de réserver : un envoi en double ne doit retirer aucune part.
    const ajoutee = await ajouterCommande(connexion, {
      ...demande,
      ...commande,
      venteId: vente.id,
      creeeLe: maintenant,
    })
    if (ajoutee && !(await reserverParts(connexion, vente.id, parts, maintenant))) {
      // La vente est relue : un autre client a pu prendre des parts entre-temps.
      const relue = await trouverVenteOuverte(connexion)
      if (relue && relue.id !== vente.id) {
        // Une autre vente a ouvert : son stock n'explique pas ce refus.
        throw new CommandeRefusee('COMMANDES_FERMEES', 'Cette vente vient de fermer.')
      }
      throw expliquerRefus(relue, maintenant)
    }
    // Lue dans la base, la réponse est la même pour les deux envois.
    return (await trouverCommande(connexion, demande.cleEnvoi))!
  })
}

function expliquerRefus(vente: VenteOuverte | null, maintenant: Date) {
  if (!vente) {
    return new CommandeRefusee('AUCUNE_VENTE', "Aucune vente n'est ouverte pour le moment.")
  }
  if (maintenant >= vente.dateLimite) {
    return new CommandeRefusee('COMMANDES_FERMEES', 'Les commandes sont fermées.')
  }
  const restantes = vente.partsRestantes
  const reste =
    restantes === 0 ? 'plus de part' : restantes === 1 ? "qu'une part" : `que ${restantes} parts`
  return new CommandeRefusee('PARTS_INSUFFISANTES', `Il ne reste ${reste}.`)
}
