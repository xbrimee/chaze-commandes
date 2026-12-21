import type { Vente } from './vente.ts'

export type Lecture = { etat: 'vente'; vente: Vente } | { etat: 'aucune' } | { etat: 'erreur' }

/** Lit la vente ouverte. Un 404 veut dire qu'il n'y en a pas : tout autre échec est une erreur. */
export async function lireVente(): Promise<Lecture> {
  try {
    const reponse = await fetch('/api/vente')
    if (reponse.status === 404) return { etat: 'aucune' }
    if (!reponse.ok) return { etat: 'erreur' }
    const corps: unknown = await reponse.json()
    // Une vente que la page ne saurait pas afficher devient une erreur, avec « Réessayer ».
    return estVente(corps) ? { etat: 'vente', vente: corps } : { etat: 'erreur' }
  } catch {
    // Pas de réseau, ou une réponse qui n'est pas du JSON.
    return { etat: 'erreur' }
  }
}

type Objet = Record<string, unknown>

const estObjet = (valeur: unknown): valeur is Objet => typeof valeur === 'object' && valeur !== null
const estEntier = (valeur: unknown) => Number.isInteger(valeur) && (valeur as number) >= 0
const estDate = (valeur: unknown) => typeof valeur === 'string' && !Number.isNaN(Date.parse(valeur))

/** Vérifie tout ce que la page lit, et seulement ça. */
function estVente(corps: unknown): corps is Vente {
  if (!estObjet(corps) || !estObjet(corps.livraison) || !Array.isArray(corps.formules)) return false
  const { livraison, formules } = corps
  return (
    typeof corps.plat === 'string' &&
    typeof corps.dateVente === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(corps.dateVente) &&
    estDate(corps.dateLimite) &&
    estEntier(corps.partsRestantes) &&
    typeof corps.commandesOuvertes === 'boolean' &&
    estEntier(livraison.fraisXpf) &&
    (livraison.offerteDes === null || estEntier(livraison.offerteDes)) &&
    formules.every(
      (formule: unknown) =>
        estObjet(formule) &&
        estEntier(formule.id) &&
        typeof formule.nom === 'string' &&
        estEntier(formule.prixXpf),
    )
  )
}
