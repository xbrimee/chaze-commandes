import { z } from 'zod'
import type { Base } from '../base/base.ts'
import { ajouterVente, type NouvelleVente } from '../depots/vente.ts'
import { Refus } from './refus.ts'

const INCOMPLETE = 'La demande est incomplète.'
const PARTS_MAX = 1000
const PRIX_MAX = 100_000

const entier = (min: number, max: number) => {
  const message = `Indiquez un nombre entier, entre ${min} et ${max}.`
  return z.int(message).min(min, message).max(max, message)
}

const texte = (vide: string) =>
  z.string(vide).trim().min(1, vide).max(100, 'Ce texte est trop long : 100 signes au plus.')

const schema = z.object({
  plat: texte('Indiquez le plat.'),
  dateVente: z.iso.date('Indiquez le jour de la vente.'),
  // Un instant avec son décalage : l'heure ne dépend ni du téléphone, ni du serveur.
  dateLimite: z.iso
    .datetime({ offset: true, error: "Indiquez la date et l'heure limites." })
    .transform((instant) => new Date(instant)),
  parts: entier(1, PARTS_MAX),
  livraison: z.object(
    { fraisXpf: entier(0, PRIX_MAX), offerteDes: entier(1, PARTS_MAX).nullable() },
    INCOMPLETE,
  ),
  formules: z
    .array(
      z.object({ nom: texte('Indiquez le nom de la formule.'), prixXpf: entier(1, PRIX_MAX) }),
      INCOMPLETE,
    )
    .min(1, 'Ajoutez au moins une formule.')
    .max(10, 'Une vente a 10 formules au plus.'),
})

/** Prépare une vente, que les clients ne voient pas encore. Renvoie son numéro. */
export async function preparerVente(base: Base, corps: unknown, maintenant: Date) {
  const vente = lireVente(corps, maintenant)
  // Une vente et ses formules ensemble, ou rien (R03).
  return base.transaction((connexion) => ajouterVente(connexion, vente))
}

/** Vérifie la demande, et signale tous les champs à corriger en une fois. */
function lireVente(corps: unknown, maintenant: Date) {
  const { success, data, error } = schema.safeParse(corps)
  const erreurs = success
    ? verifierRegles(data, maintenant)
    : error.issues
        .filter(({ path }) => path.length > 0)
        .map(({ path, message }) => [path.join('.'), message])
  if (!success || erreurs.length > 0) {
    throw new Refus(
      'DEMANDE_INVALIDE',
      'Certains champs sont à corriger.',
      Object.fromEntries(erreurs),
    )
  }
  return data
}

function verifierRegles({ dateVente, dateLimite, formules }: NouvelleVente, maintenant: Date) {
  const erreurs: [champ: string, message: string][] = []
  if (maintenant >= dateLimite) {
    erreurs.push(['dateLimite', 'Cette date limite est déjà passée.'])
  } else if (jourATahiti(dateLimite) > dateVente) {
    erreurs.push(['dateLimite', 'La date limite est au plus tard le jour de la vente.'])
  }
  const noms = formules.map(({ nom }) => nom.toLowerCase())
  noms.forEach((nom, i) => {
    if (noms.indexOf(nom) < i) {
      erreurs.push([`formules.${i}.nom`, 'Une autre formule porte déjà ce nom.'])
    }
  })
  return erreurs
}

/** Tahiti est à UTC−10 toute l'année : il n'y a pas d'heure d'été. */
const jourATahiti = (instant: Date) =>
  new Date(instant.getTime() - 10 * 3_600_000).toISOString().slice(0, 10)
