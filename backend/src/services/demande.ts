import { z } from 'zod'
import { CommandeRefusee, type DemandeCommande } from './commande.ts'

const TELEPHONE = 'Indiquez un numéro à 8 chiffres qui commence par 87, 88 ou 89.'
const INCOMPLETE = 'La demande est incomplète.'

// Les champs qui ne sont pas décrits ici, comme un prix, sont retirés par Zod (R09).
const schema = z.object(
  {
    cleEnvoi: z.uuid(INCOMPLETE),
    nomClient: z
      .string('Indiquez votre nom.')
      .trim()
      .min(1, 'Indiquez votre nom.')
      .max(100, 'Le nom est trop long.'),
    // Un téléphone peut ajouter l'indicatif tout seul en remplissant le formulaire.
    telephone: z
      .string(TELEPHONE)
      .transform((saisi) => saisi.replace(/[\s.-]/g, '').replace(/^(\+|00)689/, ''))
      .pipe(z.string().regex(/^8[789]\d{6}$/, TELEPHONE)),
    remise: z.enum(['maroe', 'fare', 'parea'], 'Choisissez le retrait ou la livraison.'),
    lieuDepose: z
      .string(INCOMPLETE)
      .trim()
      .max(200, "L'endroit où déposer est trop long.")
      .nullish(),
    lignes: z.array(
      z.object({ formuleId: z.number(INCOMPLETE), quantite: z.number(INCOMPLETE) }, INCOMPLETE),
      INCOMPLETE,
    ),
  },
  INCOMPLETE,
)

/** Vérifie ce que le navigateur envoie, et n'en garde que les données utiles (R13). */
export function lireDemande(corps: unknown): DemandeCommande {
  const { success, data, error } = schema.safeParse(corps)
  if (!success) {
    throw new CommandeRefusee('DEMANDE_INVALIDE', error.issues[0]?.message ?? INCOMPLETE)
  }
  return { ...data, lieuDepose: data.remise === 'maroe' ? null : (data.lieuDepose ?? null) }
}
