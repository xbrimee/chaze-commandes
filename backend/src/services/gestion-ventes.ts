import { z } from 'zod'
import type { Base } from '../base/base.ts'
import { ajouterVente, trouverVenteEnvoyee, type NouvelleVente } from '../depots/vente.ts'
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

const formule = z.object(
  { nom: texte('Indiquez le nom de la formule.'), prixXpf: entier(1, PRIX_MAX) },
  INCOMPLETE,
)

/**
 * Tous les champs à corriger sont signalés en une fois. Zod saute les contrôles
 * qui suivent une erreur : `when` garde ceux dont les données sont lisibles.
 */
const schema = (maintenant: Date) =>
  z
    .object(
      {
        cleEnvoi: z.uuid(INCOMPLETE),
        plat: texte('Indiquez le plat.'),
        dateVente: z.iso.date('Indiquez le jour de la vente.'),
        // Un instant avec son décalage : l'heure ne dépend ni du téléphone, ni du serveur.
        dateLimite: z.iso
          .datetime({ offset: true, error: "Indiquez la date et l'heure limites." })
          .transform((instant) => new Date(instant))
          .refine((limite) => maintenant < limite, 'Cette date limite est déjà passée.'),
        parts: entier(1, PARTS_MAX),
        livraison: z.object(
          { fraisXpf: entier(0, PRIX_MAX), offerteDes: entier(1, PARTS_MAX).nullable() },
          INCOMPLETE,
        ),
        formules: z
          .array(formule, INCOMPLETE)
          .min(1, 'Ajoutez au moins une formule.')
          .max(10, 'Une vente a 10 formules au plus.')
          .superRefine(signalerDoublons, { when: ({ value }) => Array.isArray(value) }),
      },
      INCOMPLETE,
    )
    .refine(({ dateVente, dateLimite }) => jourATahiti(dateLimite) <= dateVente, {
      path: ['dateLimite'],
      error: 'La date limite est au plus tard le jour de la vente.',
      when: ({ issues }) =>
        issues.every(({ path: [champ] = [] }) => champ && champ !== 'dateVente' && champ !== 'dateLimite'),
    })

/** Les formules peuvent être mal remplies : seuls les noms lisibles sont comparés. */
function signalerDoublons(formules: Partial<z.output<typeof formule>>[], contexte: z.RefinementCtx) {
  const noms = formules.map((lue) => (typeof lue?.nom === 'string' ? lue.nom.toLowerCase() : ''))
  noms.forEach((nom, i) => {
    if (nom && noms.indexOf(nom) < i) {
      contexte.addIssue({
        code: 'custom',
        path: [i, 'nom'],
        message: 'Une autre formule porte déjà ce nom.',
      })
    }
  })
}

/**
 * Prépare une vente, que les clients ne voient pas encore. Renvoie son numéro, le
 * même pour un envoi reçu deux fois (R17).
 */
export async function preparerVente(base: Base, corps: unknown, maintenant: Date) {
  const envoi = z.object({ cleEnvoi: z.uuid() }).safeParse(corps)
  // Une vente et ses formules ensemble, ou rien (R03).
  return base.transaction(async (connexion) => {
    // Avant les contrôles : la date limite a pu passer depuis le premier envoi.
    const deja = envoi.success && (await trouverVenteEnvoyee(connexion, envoi.data.cleEnvoi))
    if (deja) return deja
    const vente = lireVente(corps, maintenant)
    // Null si le même envoi, arrivé au même instant, vient de l'enregistrer.
    return (await ajouterVente(connexion, vente)) ?? trouverVenteEnvoyee(connexion, vente.cleEnvoi)
  })
}

function lireVente(corps: unknown, maintenant: Date): NouvelleVente {
  const { success, data, error } = schema(maintenant).safeParse(corps)
  if (success) return data
  const champs = error.issues
    .filter(({ path }) => path.length > 0)
    .map(({ path, message }) => [path.join('.'), message])
  throw new Refus(
    'DEMANDE_INVALIDE',
    'Certains champs sont à corriger.',
    Object.fromEntries(champs),
  )
}

/** Tahiti est à UTC−10 toute l'année : il n'y a pas d'heure d'été. */
const jourATahiti = (instant: Date) =>
  new Date(instant.getTime() - 10 * 3_600_000).toISOString().slice(0, 10)
