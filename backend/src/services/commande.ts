import type { Formule } from '../depots/vente.ts'

// Bien plus que le stock d'une vente. Au-delà, un total pourrait devenir inexact.
const QUANTITE_MAX = 1000

export type LigneDemandee = { formuleId: number; quantite: number }

/** Une règle de gestion refuse la commande. Le message peut être montré au client. */
export class CommandeRefusee extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/**
 * Calcule le total avec les prix enregistrés (R09). `formules` contient
 * seulement celles de la vente : une formule d'une autre vente est inconnue.
 */
export function calculerCommande(demande: LigneDemandee[], formules: Formule[]) {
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

  const totalXpf = lignes.reduce(
    (total, ligne) => total + ligne.quantite * ligne.prixUnitaireXpf,
    0,
  )
  return { lignes, totalXpf }
}
