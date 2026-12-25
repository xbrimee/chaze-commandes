import type { Demande } from './commande.ts'
import type { Remise } from './panier.ts'
import type { DemandeVente } from './saisie-vente.ts'
import type { Vente, VenteDeGestion } from './vente.ts'

export type Lecture = { etat: 'vente'; vente: Vente } | { etat: 'aucune' } | { etat: 'erreur' }

/** Lit la vente ouverte. Un 404 veut dire qu'il n'y en a pas : tout autre échec est une erreur. */
export async function lireVente(delaiMs?: number): Promise<Lecture> {
  try {
    const { reponse, corps } = await demander('/api/vente', {}, delaiMs)
    if (reponse.status === 404) return { etat: 'aucune' }
    if (!reponse.ok) return { etat: 'erreur' }
    // Une vente que la page ne saurait pas afficher devient une erreur, avec « Réessayer ».
    return estVente(corps) ? { etat: 'vente', vente: corps } : { etat: 'erreur' }
  } catch {
    // Pas de réseau, délai dépassé, ou une réponse qui n'est pas du JSON.
    return { etat: 'erreur' }
  }
}

/** La commande enregistrée, telle que le serveur l'a calculée (R09), avec le jeton de son lien (D13). */
export type CommandeEnregistree = {
  jeton: string
  lignes: { formuleId: number; quantite: number; prixUnitaireXpf: number }[]
  fraisLivraisonXpf: number
  totalXpf: number
}

/** Une commande vue par son lien : sans le nom, le téléphone ni l'endroit de dépose (R14). */
export type CommandeVue = {
  jeton: string
  etat: 'enregistree' | 'prete' | 'remise' | 'annulee'
  remise: Remise
  lignes: { formuleId: number; nom: string; quantite: number; prixUnitaireXpf: number }[]
  fraisLivraisonXpf: number
  totalXpf: number
  /** Calculé par le serveur : l'heure du téléphone peut être fausse (R19). */
  annulable: boolean
  vente: { plat: string; dateVente: string; dateLimite: string }
}

/** Une commande vue par Chaze. Les données du client sont null une fois effacées (R15). */
export type CommandeDeGestion = Omit<CommandeVue, 'jeton' | 'annulable' | 'vente'> & {
  id: number
  nomClient: string | null
  telephone: string | null
  lieuDepose: string | null
}

export type LectureCommande =
  | { etat: 'commande'; commande: CommandeVue }
  | { etat: 'inconnue' }
  | { etat: 'erreur' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Lit la commande d'un lien. Un 404 veut dire qu'elle n'existe pas : tout autre échec est une erreur. */
export async function lireCommande(jeton: string, delaiMs?: number): Promise<LectureCommande> {
  // Un lien abîmé ne désigne aucune commande : inutile de le demander au serveur.
  if (!UUID.test(jeton)) return { etat: 'inconnue' }
  try {
    const { reponse, corps } = await demander(`/api/commandes/${jeton}`, {}, delaiMs)
    if (reponse.status === 404) return { etat: 'inconnue' }
    if (!reponse.ok) return { etat: 'erreur' }
    return estCommandeVue(corps) ? { etat: 'commande', commande: corps } : { etat: 'erreur' }
  } catch {
    return { etat: 'erreur' }
  }
}

/** `champs` donne le message de chaque champ à corriger, par exemple `formules.0.nom`. */
type Refus = { etat: 'refusee'; code: string; message: string; champs?: Record<string, string> }

export type Envoi =
  | { etat: 'enregistree'; commande: CommandeEnregistree }
  | Refus
  | { etat: 'erreur' }

/**
 * Envoie la commande. Un refus du serveur garde son message, fait pour le client.
 * Sans réseau ou en cas de panne, la commande a pu partir ou non : le client
 * réessaie avec la même clé, et le serveur ne l'enregistre qu'une fois (R17).
 */
export async function envoyerCommande(demande: Demande, delaiMs?: number): Promise<Envoi> {
  const envoi = await envoyer('/api/commandes', enJson(demande), delaiMs)
  if (envoi.etat !== 'recue') return envoi
  return estCommande(envoi.corps)
    ? { etat: 'enregistree', commande: envoi.corps }
    : { etat: 'erreur' }
}

export type ResultatAnnulation =
  | { etat: 'annulee'; commande: CommandeVue }
  | Refus
  | { etat: 'erreur' }

/**
 * Annule la commande d'un lien (R19). Après une erreur, elle est peut-être déjà
 * annulée : le client réessaie sans risque, ses parts ne sont rendues qu'une fois (R12).
 */
export async function annulerCommande(
  jeton: string,
  delaiMs?: number,
): Promise<ResultatAnnulation> {
  const envoi = await envoyer(`/api/commandes/${jeton}/annulation`, {}, delaiMs)
  if (envoi.etat !== 'recue') return envoi
  return estCommandeVue(envoi.corps) && envoi.corps.etat === 'annulee'
    ? { etat: 'annulee', commande: envoi.corps }
    : { etat: 'erreur' }
}

export type Session = 'ouverte' | 'fermee' | 'erreur'

/** Dit si cet appareil est connecté à la gestion. Le cookie, lui, reste invisible (D15). */
export async function lireSession(delaiMs?: number): Promise<Session> {
  try {
    const { reponse, corps } = await demander('/api/gestion/session', {}, delaiMs)
    if (reponse.status === 401) return 'fermee'
    return reponse.ok && estObjet(corps) && corps.connecte === true ? 'ouverte' : 'erreur'
  } catch {
    return 'erreur'
  }
}

export async function seConnecter(
  motDePasse: string,
): Promise<{ etat: 'ouverte' } | Refus | { etat: 'erreur' }> {
  const envoi = await envoyer('/api/gestion/connexion', enJson({ motDePasse }))
  if (envoi.etat !== 'recue') return envoi
  const ouverte = estObjet(envoi.corps) && envoi.corps.connecte === true
  return { etat: ouverte ? 'ouverte' : 'erreur' }
}

/** Renvoie false si la session est peut-être encore ouverte. Un refus veut dire qu'elle ne l'est plus. */
export async function seDeconnecter(): Promise<boolean> {
  const envoi = await envoyer('/api/gestion/deconnexion', {})
  if (envoi.etat === 'refusee') return envoi.code === 'CONNEXION_REQUISE'
  return envoi.etat === 'recue' && estObjet(envoi.corps) && envoi.corps.connecte === false
}

const enJson = (corps: unknown) => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(corps),
})

/** Interroge l'API. Au-delà de delaiMs, réponse comprise, la demande est abandonnée et lève une erreur. */
async function demander(adresse: string, options: RequestInit, delaiMs = 15_000) {
  // AbortController et setTimeout plutôt qu'AbortSignal.timeout, absent avant iOS 16.
  const abandon = new AbortController()
  let minuterie: ReturnType<typeof setTimeout> | undefined
  const delai = new Promise<never>((_, depasse) => {
    minuterie = setTimeout(() => {
      abandon.abort()
      depasse(new Error('Délai dépassé'))
    }, delaiMs)
  })
  try {
    const envoi = fetch(adresse, { ...options, signal: abandon.signal })
    // Le délai couvre l'arrivée de la réponse et la lecture de son corps.
    const reponse = await Promise.race([envoi, delai])
    const corps: unknown = await Promise.race([reponse.json(), delai])
    return { reponse, corps }
  } finally {
    clearTimeout(minuterie)
  }
}

/** Un POST vers l'API, sauf autre méthode : la réponse reçue, un refus avec son message, ou une erreur. */
async function envoyer(
  adresse: string,
  options: RequestInit,
  delaiMs?: number,
): Promise<{ etat: 'recue'; corps: unknown } | Refus | { etat: 'erreur' }> {
  try {
    const { reponse, corps } = await demander(adresse, { method: 'POST', ...options }, delaiMs)
    if (reponse.ok) return { etat: 'recue', corps }
    if (reponse.status < 500 && estObjet(corps)) {
      const { code, message, champs } = corps
      if (typeof code === 'string' && typeof message === 'string') {
        return { etat: 'refusee', code, message, ...(sontTextes(champs) && { champs }) }
      }
    }
    return { etat: 'erreur' }
  } catch {
    return { etat: 'erreur' }
  }
}

export type LectureVentes =
  | { etat: 'ventes'; ventes: VenteDeGestion[] }
  | { etat: 'fermee' }
  | { etat: 'erreur' }

const VENTES = '/api/gestion/ventes'

/** Lit toutes les ventes. « fermee » veut dire que la session a expiré (R14). */
export async function lireVentes(delaiMs?: number): Promise<LectureVentes> {
  try {
    const { reponse, corps } = await demander(VENTES, {}, delaiMs)
    if (reponse.status === 401) return { etat: 'fermee' }
    return reponse.ok ? enVentes(corps) : { etat: 'erreur' }
  } catch {
    return { etat: 'erreur' }
  }
}

export type LectureCommandes =
  | { etat: 'commandes'; commandes: CommandeDeGestion[] }
  | { etat: 'fermee' }
  | { etat: 'erreur' }

/** Lit les commandes d'une vente. « fermee » veut dire que la session a expiré (R14). */
export async function lireCommandes(venteId: number, delaiMs?: number): Promise<LectureCommandes> {
  try {
    const { reponse, corps } = await demander(`${VENTES}/${venteId}/commandes`, {}, delaiMs)
    if (reponse.status === 401) return { etat: 'fermee' }
    return reponse.ok ? enCommandes(corps) : { etat: 'erreur' }
  } catch {
    return { etat: 'erreur' }
  }
}

export type ActionCommande = 'remise' | 'attente' | 'annulation'

/**
 * Marque une commande remise, la remet en attente ou l'annule. Le serveur renvoie les commandes
 * de la vente à jour. Après une erreur, c'est peut-être déjà fait : réessayer est sans risque.
 */
export async function agirSurCommande(
  id: number,
  action: ActionCommande,
  delaiMs?: number,
): Promise<LectureCommandes | Refus> {
  const envoi = await envoyer(`/api/gestion/commandes/${id}/${action}`, {}, delaiMs)
  if (envoi.etat === 'recue') return enCommandes(envoi.corps)
  return estExpiree(envoi) ? { etat: 'fermee' } : envoi
}

export type ActionVente = 'ouverture' | 'fermeture' | 'suppression'

/** Ouvre, ferme ou supprime une vente. Le serveur renvoie la liste à jour. */
export async function agirSurVente(
  id: number,
  action: ActionVente,
  delaiMs?: number,
): Promise<LectureVentes | Refus> {
  const envoi =
    action === 'suppression'
      ? await envoyer(`${VENTES}/${id}`, { method: 'DELETE' }, delaiMs)
      : await envoyer(`${VENTES}/${id}/${action}`, {}, delaiMs)
  if (envoi.etat === 'recue') return enVentes(envoi.corps)
  return estExpiree(envoi) ? { etat: 'fermee' } : envoi
}

/**
 * Prépare une vente, que les clients ne voient pas encore. Après une erreur, elle est
 * peut-être enregistrée : renvoyée avec la même clé, elle ne sera pas en double (R17).
 */
export async function creerVente(
  demande: DemandeVente & { cleEnvoi: string },
  delaiMs?: number,
): Promise<{ etat: 'creee' } | { etat: 'fermee' } | Refus | { etat: 'erreur' }> {
  const envoi = await envoyer(VENTES, enJson(demande), delaiMs)
  if (envoi.etat === 'recue') {
    return { etat: estObjet(envoi.corps) && estEntier(envoi.corps.id) ? 'creee' : 'erreur' }
  }
  return estExpiree(envoi) ? { etat: 'fermee' } : envoi
}

const estExpiree = (envoi: Refus | { etat: 'erreur' }) =>
  envoi.etat === 'refusee' && envoi.code === 'CONNEXION_REQUISE'

const enVentes = (corps: unknown): LectureVentes =>
  Array.isArray(corps) && corps.every(estVenteDeGestion)
    ? { etat: 'ventes', ventes: corps }
    : { etat: 'erreur' }

const enCommandes = (corps: unknown): LectureCommandes =>
  Array.isArray(corps) && corps.every(estCommandeDeGestion)
    ? { etat: 'commandes', commandes: corps }
    : { etat: 'erreur' }

type Objet = Record<string, unknown>

const estObjet = (valeur: unknown): valeur is Objet => typeof valeur === 'object' && valeur !== null
const sontTextes = (valeur: unknown): valeur is Record<string, string> =>
  estObjet(valeur) && Object.values(valeur).every((texte) => typeof texte === 'string')
const estEntier = (valeur: unknown) => Number.isInteger(valeur) && (valeur as number) >= 0
const estDate = (valeur: unknown) => typeof valeur === 'string' && !Number.isNaN(Date.parse(valeur))
// « 2027-02-30 » deviendrait le 2 mars : le jour relu doit être celui qui a été reçu.
const estJour = (valeur: unknown) =>
  estDate(valeur) && new Date(valeur as string).toISOString().slice(0, 10) === valeur

/** Vérifie tout ce que la page lit, et seulement ça. */
const estVente = (corps: unknown): corps is Vente =>
  estVenteDecrite(corps) && typeof corps.commandesOuvertes === 'boolean'

/** Ce qu'une vente a en commun pour un client et pour la gestion. */
function estVenteDecrite(corps: unknown): corps is Omit<Vente, 'commandesOuvertes'> & Objet {
  if (!estObjet(corps) || !estObjet(corps.livraison) || !Array.isArray(corps.formules)) return false
  const { livraison, formules } = corps
  return (
    typeof corps.plat === 'string' &&
    estJour(corps.dateVente) &&
    estDate(corps.dateLimite) &&
    estEntier(corps.partsRestantes) &&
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

const ETATS_VENTE = new Set(['preparee', 'ouverte', 'fermee'])

const estVenteDeGestion = (vente: unknown): vente is VenteDeGestion =>
  estVenteDecrite(vente) &&
  estEntier(vente.id) &&
  ETATS_VENTE.has(vente.etat as string) &&
  estEntier(vente.partsTotal) &&
  typeof vente.limitePassee === 'boolean'

function estCommande(corps: unknown): corps is CommandeEnregistree {
  return (
    estObjet(corps) &&
    // Le jeton finit dans l'adresse du lien : il doit avoir la forme d'un UUID.
    typeof corps.jeton === 'string' &&
    UUID.test(corps.jeton) &&
    estEntier(corps.fraisLivraisonXpf) &&
    estEntier(corps.totalXpf) &&
    Array.isArray(corps.lignes) &&
    corps.lignes.every(
      (ligne: unknown) =>
        estObjet(ligne) &&
        estEntier(ligne.formuleId) &&
        estEntier(ligne.quantite) &&
        estEntier(ligne.prixUnitaireXpf),
    )
  )
}

const ETATS = new Set(['enregistree', 'prete', 'remise', 'annulee'])
const REMISES = new Set(['maroe', 'fare', 'parea'])

function estCommandeVue(corps: unknown): corps is CommandeVue {
  if (!estCommandeDecrite(corps) || !estObjet(corps.vente)) return false
  const { vente } = corps
  return (
    typeof corps.jeton === 'string' &&
    typeof corps.annulable === 'boolean' &&
    typeof vente.plat === 'string' &&
    estJour(vente.dateVente) &&
    estDate(vente.dateLimite)
  )
}

const estTexteOuNull = (valeur: unknown) => valeur === null || typeof valeur === 'string'

const estCommandeDeGestion = (corps: unknown): corps is CommandeDeGestion =>
  estCommandeDecrite(corps) &&
  estEntier(corps.id) &&
  estTexteOuNull(corps.nomClient) &&
  estTexteOuNull(corps.telephone) &&
  estTexteOuNull(corps.lieuDepose)

/** Ce qu'une commande a en commun pour le client et pour la gestion. */
function estCommandeDecrite(
  corps: unknown,
): corps is Omit<CommandeVue, 'jeton' | 'annulable' | 'vente'> & Objet {
  return (
    estObjet(corps) &&
    ETATS.has(corps.etat as string) &&
    REMISES.has(corps.remise as string) &&
    estEntier(corps.fraisLivraisonXpf) &&
    estEntier(corps.totalXpf) &&
    Array.isArray(corps.lignes) &&
    corps.lignes.every(
      (ligne: unknown) =>
        estObjet(ligne) &&
        estEntier(ligne.formuleId) &&
        typeof ligne.nom === 'string' &&
        estEntier(ligne.quantite) &&
        estEntier(ligne.prixUnitaireXpf),
    )
  )
}
