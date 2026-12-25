import { afterEach, describe, expect, it, vi } from 'vitest'
import { annulerCommande, creerVente, envoyerCommande, lireCommande, lireCommandes, lireSession, lireVente, lireVentes } from '../src/api.ts'
import type { Demande } from '../src/commande.ts'
import type { DemandeVente } from '../src/saisie-vente.ts'

const DEMANDE: Demande = {
  cleEnvoi: '3f0c2a9e-5b1d-4c7a-9e42-8d6f1b2a7c30',
  nomClient: 'Client Exemple',
  telephone: '87000000',
  remise: 'fare',
  lieuDepose: 'Devant le magasin',
  lignes: [{ formuleId: 1, quantite: 2 }],
}

const ENREGISTREE = {
  jeton: '9b2e6f1c-7d4a-4e8b-a3c5-1f0d2e3b4c5a',
  lignes: [{ formuleId: 1, quantite: 2, prixUnitaireXpf: 1000 }],
  fraisLivraisonXpf: 100,
  totalXpf: 2100,
}

const json = (corps: unknown, status: number) =>
  new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })

function repondre(reponse: Response | Error) {
  const appels = vi.fn<typeof fetch>()
  if (reponse instanceof Error) appels.mockRejectedValueOnce(reponse)
  else appels.mockResolvedValueOnce(reponse)
  vi.stubGlobal('fetch', appels)
  return appels
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('L’envoi de la commande', () => {
  it('envoie la demande en JSON à POST /api/commandes', async () => {
    const appels = repondre(json(ENREGISTREE, 201))

    await envoyerCommande(DEMANDE)

    const [adresse, options] = appels.mock.calls[0]!
    expect(adresse).toBe('/api/commandes')
    expect(options?.method).toBe('POST')
    expect(new Headers(options?.headers).get('Content-Type')).toBe('application/json')
    expect(JSON.parse(options?.body as string)).toEqual(DEMANDE)
  })

  it('R09 : renvoie la commande telle que le serveur l’a calculée, avec le jeton de son lien', async () => {
    repondre(json(ENREGISTREE, 201))

    expect(await envoyerCommande(DEMANDE)).toEqual({ etat: 'enregistree', commande: ENREGISTREE })
  })

  it('R07 : transmet le message d’un refus, à montrer au client', async () => {
    repondre(json({ code: 'PARTS_INSUFFISANTES', message: 'Il ne reste que 2 parts.' }, 409))

    expect(await envoyerCommande(DEMANDE)).toEqual({
      etat: 'refusee',
      code: 'PARTS_INSUFFISANTES',
      message: 'Il ne reste que 2 parts.',
    })
  })

  it('R17 : sans réseau, signale une erreur pour que le client réessaie', async () => {
    repondre(new TypeError('Failed to fetch'))

    expect(await envoyerCommande(DEMANDE)).toEqual({ etat: 'erreur' })
  })

  it('abandonne un envoi resté sans réponse, pour que le client réessaie (R17)', async () => {
    // Comme un réseau bloqué : rien n'arrive, jusqu'à ce que l'envoi soit abandonné.
    vi.stubGlobal('fetch', (_adresse: string, { signal }: RequestInit) =>
      new Promise((_, echoue) => signal?.addEventListener('abort', () => echoue(signal.reason))),
    )

    expect(await envoyerCommande(DEMANDE, 20)).toEqual({ etat: 'erreur' })
  })

  it('abandonne aussi une réponse dont le corps n’arrive jamais', async () => {
    // Les en-têtes sont arrivés, puis le réseau se bloque pendant la lecture du corps.
    const bloquee = { ok: true, status: 201, json: () => new Promise(() => {}) } as Response
    repondre(bloquee)

    expect(await envoyerCommande(DEMANDE, 20)).toEqual({ etat: 'erreur' })
  })

  it('marche sans AbortSignal.timeout, absent avant iOS 16', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      throw new TypeError('AbortSignal.timeout is not a function')
    })
    repondre(json(ENREGISTREE, 201))

    expect(await envoyerCommande(DEMANDE)).toEqual({ etat: 'enregistree', commande: ENREGISTREE })
  })

  it('traite une panne du serveur comme une erreur, pas comme un refus', async () => {
    repondre(json({ code: 'ERREUR_INTERNE', message: 'Un problème est survenu.' }, 500))

    expect(await envoyerCommande(DEMANDE)).toEqual({ etat: 'erreur' })
  })

  it('traite une réponse illisible comme une erreur', async () => {
    repondre(new Response('<html>passerelle</html>', { status: 502 }))
    expect(await envoyerCommande(DEMANDE)).toEqual({ etat: 'erreur' })

    repondre(json({ totalXpf: 'beaucoup' }, 201))
    expect(await envoyerCommande(DEMANDE)).toEqual({ etat: 'erreur' })

    // Le jeton finit dans l'adresse du lien : il doit avoir la forme attendue.
    repondre(json({ ...ENREGISTREE, jeton: '../vente' }, 201))
    expect(await envoyerCommande(DEMANDE)).toEqual({ etat: 'erreur' })
  })
})

const JETON = '9b2e6f1c-7d4a-4e8b-a3c5-1f0d2e3b4c5a'
const VUE = {
  jeton: JETON,
  etat: 'enregistree',
  remise: 'fare',
  lignes: [{ formuleId: 1, nom: 'avec riz', quantite: 2, prixUnitaireXpf: 1000 }],
  fraisLivraisonXpf: 100,
  totalXpf: 2100,
  annulable: true,
  vente: { plat: 'Porc au caramel', dateVente: '2027-01-08', dateLimite: '2027-01-07T06:00:00.000Z' },
}

describe('La commande d’un lien', () => {
  it('R18 : lit la commande à GET /api/commandes/:jeton', async () => {
    const appels = repondre(json(VUE, 200))

    expect(await lireCommande(JETON)).toEqual({ etat: 'commande', commande: VUE })
    expect(appels.mock.calls[0]![0]).toBe(`/api/commandes/${JETON}`)
  })

  it('dit qu’un jeton inconnu du serveur ne mène à aucune commande', async () => {
    repondre(json({ code: 'COMMANDE_INCONNUE', message: 'Cette commande n’existe pas.' }, 404))

    expect(await lireCommande(JETON)).toEqual({ etat: 'inconnue' })
  })

  it('ne demande rien au serveur pour un lien abîmé', async () => {
    const appels = repondre(json(VUE, 200))

    expect(await lireCommande('9b2e6f1c-7d4a')).toEqual({ etat: 'inconnue' })
    expect(await lireCommande('..%2F..%2Fvente')).toEqual({ etat: 'inconnue' })
    expect(appels).not.toHaveBeenCalled()
  })

  it.each([
    ['sans réseau', new TypeError('Failed to fetch')],
    ['en panne', json({ code: 'ERREUR_INTERNE', message: 'Un problème est survenu.' }, 500)],
    ['avec un état inconnu', json({ ...VUE, etat: 'perdue' }, 200)],
    ['avec une réponse illisible', new Response('<html>', { status: 200 })],
    ['avec un 404 qui ne vient pas de l’API', new Response('<html>', { status: 404 })],
  ])('signale une erreur %s, pour que le client réessaie', async (_cas, reponse) => {
    repondre(reponse)

    expect(await lireCommande(JETON)).toEqual({ etat: 'erreur' })
  })
})

describe('L’annulation d’une commande', () => {
  const ANNULEE = { ...VUE, etat: 'annulee', annulable: false }

  it('R19 : demande l’annulation à POST /api/commandes/:jeton/annulation', async () => {
    const appels = repondre(json(ANNULEE, 200))

    expect(await annulerCommande(JETON)).toEqual({ etat: 'annulee', commande: ANNULEE })
    const [adresse, options] = appels.mock.calls[0]!
    expect(adresse).toBe(`/api/commandes/${JETON}/annulation`)
    expect(options?.method).toBe('POST')
  })

  it('R19 : transmet le message d’un refus, à montrer au client', async () => {
    const refus = { code: 'ANNULATION_FERMEE', message: 'Les commandes sont fermées.' }
    repondre(json(refus, 409))

    expect(await annulerCommande(JETON)).toEqual({ etat: 'refusee', ...refus })
  })

  it.each([
    ['sans réseau', new TypeError('Failed to fetch')],
    ['en panne', json({ code: 'ERREUR_INTERNE', message: 'Un problème est survenu.' }, 500)],
    ['avec une commande restée enregistrée', json(VUE, 200)],
  ])('R12 : signale une erreur %s, pour que le client réessaie', async (_cas, reponse) => {
    repondre(reponse)

    expect(await annulerCommande(JETON)).toEqual({ etat: 'erreur' })
  })

  it('abandonne une annulation restée sans réponse', async () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}))

    expect(await annulerCommande(JETON, 20)).toEqual({ etat: 'erreur' })
  })
})

describe('La création d’une vente', () => {
  const VENTE: DemandeVente & { cleEnvoi: string } = {
    cleEnvoi: DEMANDE.cleEnvoi,
    plat: 'Porc au caramel',
    dateVente: '2027-01-08',
    dateLimite: '2027-01-06T20:00:00-10:00',
    parts: 0,
    livraison: { fraisXpf: 100, offerteDes: null },
    formules: [{ nom: 'avec riz', prixXpf: 1000 }],
  }

  it('R02 : envoie la vente à POST /api/gestion/ventes', async () => {
    const appels = repondre(json({ id: 1 }, 201))

    expect(await creerVente(VENTE)).toEqual({ etat: 'creee' })
    const [adresse, options] = appels.mock.calls[0]!
    expect([adresse, options?.method]).toEqual(['/api/gestion/ventes', 'POST'])
    expect(JSON.parse(options?.body as string)).toEqual(VENTE)
  })

  it('R02 : transmet le message de chaque champ à corriger', async () => {
    const refus = {
      code: 'DEMANDE_INVALIDE',
      message: 'Certains champs sont à corriger.',
      champs: { parts: 'Indiquez un nombre entier, entre 1 et 1000.' },
    }
    repondre(json(refus, 400))

    expect(await creerVente(VENTE)).toEqual({ etat: 'refusee', ...refus })
  })

  it.each([
    ['R14 : une session expirée', json({ code: 'CONNEXION_REQUISE', message: 'Connectez-vous.' }, 401), 'fermee'],
    ['une coupure', new TypeError('Failed to fetch'), 'erreur'],
    ['une réponse sans numéro', json({}, 201), 'erreur'],
  ])('distingue %s', async (_cas, reponse, etat) => {
    repondre(reponse)

    expect(await creerVente(VENTE)).toEqual({ etat })
  })
})

describe.each([
  ['La vente', () => lireVente(20), { etat: 'erreur' }],
  ['La commande d’un lien', () => lireCommande(JETON, 20), { etat: 'erreur' }],
  ['R14 : la session de la gestion', () => lireSession(20), 'erreur'],
  ['La liste des ventes', () => lireVentes(20), { etat: 'erreur' }],
  ['Les commandes d’une vente', () => lireCommandes(7, 20), { etat: 'erreur' }],
])('%s', (_lecture, lire, erreur) => {
  it.each([
    ['la réponse', new Promise<Response>(() => {})],
    ['son corps', { ok: true, status: 200, json: () => new Promise(() => {}) } as Response],
  ])('signale une erreur si %s n’arrive jamais, pour proposer de réessayer', async (_cas, reponse) => {
    vi.stubGlobal('fetch', async () => reponse)

    expect(await lire()).toEqual(erreur)
  })
})
