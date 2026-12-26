import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { agirSurCommande } from '../src/api.ts'
import { Commandes } from '../src/Commandes.tsx'
import type { VenteDeGestion } from '../src/vente.ts'

const VENTE: VenteDeGestion = {
  id: 7,
  plat: 'Porc au caramel',
  dateVente: '2027-01-08',
  dateLimite: '2027-01-07T06:00:00.000Z',
  etat: 'fermee',
  partsTotal: 20,
  partsRestantes: 12,
  limitePassee: true,
  livraison: { fraisXpf: 100, offerteDes: 3 },
  formules: [
    { id: 1, nom: 'avec riz', prixXpf: 1000 },
    { id: 2, nom: 'sans riz', prixXpf: 1300 },
  ],
}

const LIVREE = {
  id: 1,
  etat: 'enregistree',
  nomClient: 'Client A',
  telephone: '87000001',
  remise: 'fare',
  lieuDepose: 'Portail bleu',
  lignes: [
    { formuleId: 1, nom: 'avec riz', quantite: 2, prixUnitaireXpf: 1000 },
    { formuleId: 2, nom: 'sans riz', quantite: 1, prixUnitaireXpf: 1300 },
  ],
  fraisLivraisonXpf: 0,
  totalXpf: 3300,
}
const RETIREE = {
  ...LIVREE,
  id: 2,
  nomClient: 'Client B',
  telephone: '89000002',
  remise: 'maroe',
  lieuDepose: null,
  lignes: [{ formuleId: 1, nom: 'avec riz', quantite: 1, prixUnitaireXpf: 1000 }],
  totalXpf: 1000,
}
const REMISE = { ...RETIREE, id: 3, nomClient: 'Client C', etat: 'remise' }
const ANNULEE = { ...LIVREE, id: 4, nomClient: 'Client D', etat: 'annulee' }

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })
const EXPIREE = () => json({ code: 'CONNEXION_REQUISE', message: 'Connectez-vous pour continuer.' }, 401)
const COUPURE = new TypeError('Failed to fetch')
const bouton = (name: string) => screen.getByRole('button', { name })
/** Le bouton de la commande de ce client. */
const boutonDe = (client: string, name: string) =>
  within(screen.getByRole('heading', { name: new RegExp(`^${client}`) }).closest('li')!).getByRole('button', { name })

/** Affiche les commandes de la vente. La première réponse est la liste, les suivantes ses relectures. */
async function ouvrir(...reponses: (Response | Error | Promise<Response>)[]) {
  const appels = vi.fn<typeof fetch>()
  for (const reponse of reponses) {
    if (reponse instanceof Error) appels.mockRejectedValueOnce(reponse)
    else appels.mockReturnValueOnce(Promise.resolve(reponse))
  }
  vi.stubGlobal('fetch', appels)
  const suites = { revenir: vi.fn(), fermee: vi.fn() }
  render(<Commandes vente={VENTE} {...suites} />)
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Porc au caramel' }))
  await waitFor(() => expect(suites.fermee.mock.calls.length || !screen.queryByText('Chargement…')).toBeTruthy())
  return { ...suites, appels }
}

const lignes = (element: Element) =>
  [...element.querySelectorAll('h3, h4, p')].map((ligne) => ligne.textContent!.replaceAll('\u00a0', ' '))

/** Les lignes hors des listes : ce qu'il faut préparer, puis chaque trajet et ce qu'il y reste. */
const recapitulatif = () =>
  [...document.querySelectorAll('h3, p')]
    .filter((ligne) => !ligne.closest('li'))
    .map((ligne) => ligne.textContent!.replaceAll('\u00a0', ' '))

/** La page passe au second plan, puis revient. */
async function revenirSurLaPage() {
  for (const etat of ['hidden', 'visible']) {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(etat as DocumentVisibilityState)
    await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Les commandes d’une vente', () => {
  it('R11, R18 : montre chaque commande avec ce qu’il faut pour la servir', async () => {
    const { appels } = await ouvrir(json([REMISE, LIVREE, RETIREE]))

    expect(appels.mock.calls[0]![0]).toBe('/api/gestion/ventes/7/commandes')
    expect(screen.getAllByRole('listitem').map(lignes)).toEqual([
      ['Client C Remise', '1 avec riz', 'Total : 1 000 F', '89 00 00 02'],
      ['Client B À remettre', '1 avec riz', 'À encaisser : 1 000 F', '89 00 00 02'],
      [
        'Client A À remettre',
        '2 avec riz, 1 sans riz',
        'À déposer : Portail bleu',
        'À encaisser : 3 300 F',
        '87 00 00 01',
      ],
    ])
    expect(screen.getByRole('link', { name: /87.00.00.01/ }).getAttribute('href')).toBe('tel:+68987000001')
  })

  it('R12 : met les annulées à part, sans les compter', async () => {
    await ouvrir(json([ANNULEE, LIVREE, REMISE]))

    expect(screen.getByText(/^2.commandes, 4.parts$/)).toBeTruthy()
    expect(screen.getByText('1 à remettre')).toBeTruthy()
    const annulees = screen.getAllByRole('list').at(-1)
    expect(screen.getByRole('heading', { name: 'Commandes annulées' })).toBeTruthy()
    // Ni somme à encaisser, ni endroit où livrer : il n'y a plus rien à faire.
    expect(lignes(annulees!)).toEqual(['Client D Annulée', '2 avec riz, 1 sans riz', '87 00 00 01'])
  })

  it.each([
    ['tout est remis', [REMISE], 'Tout est remis.'],
    ['il n’y a aucune commande', [], 'Aucune commande pour le moment.'],
    ['toutes sont annulées', [ANNULEE], 'Aucune commande pour le moment.'],
  ])('dit quand %s', async (_cas, commandes, phrase) => {
    await ouvrir(json(commandes))

    expect(screen.getByText(phrase)).toBeTruthy()
  })

  it('R15 : reste lisible sans les données du client', async () => {
    await ouvrir(json([{ ...LIVREE, nomClient: null, telephone: null, lieuDepose: null }]))

    expect(lignes(screen.getByRole('listitem'))).toEqual([
      'Coordonnées effacées À remettre',
      '2 avec riz, 1 sans riz',
      'À encaisser : 3 300 F',
    ])
    expect(recapitulatif().slice(-2)).toEqual([
      'Livraison vers Fare',
      'Reste 1 commande : 2 avec riz, 1 sans riz',
    ])
  })

  it('montre un nom qui contient du HTML tel quel', async () => {
    const nomClient = '<img src=x onerror=alert(1)>'
    await ouvrir(json([{ ...LIVREE, nomClient }]))

    expect(screen.getByRole('heading', { name: `${nomClient} À remettre` })).toBeTruthy()
    expect(document.querySelector('img')).toBeNull()
  })

  it.each([
    ['sans réseau', COUPURE],
    ['en panne', json({ code: 'ERREUR_INTERNE', message: 'Un problème est survenu.' }, 500)],
    ['avec un état inconnu', json([{ ...LIVREE, etat: 'perdue' }])],
    ['sans les lignes', json([{ ...LIVREE, lignes: undefined }])],
  ])('propose de réessayer %s', async (_cas, reponse) => {
    await ouvrir(reponse, json([LIVREE]))
    expect(screen.getByRole('alert').textContent).toMatch(/^Les commandes n’ont pas pu être chargées/)

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))

    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Porc au caramel' }))
    expect(await screen.findByRole('heading', { name: /Client A/ })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('« Les ventes » revient à la liste des ventes', async () => {
    const { revenir } = await ouvrir(json([]))

    fireEvent.click(screen.getByRole('button', { name: 'Les ventes' }))

    expect(revenir).toHaveBeenCalledOnce()
  })
})

describe('Le récapitulatif', () => {
  const PAREA = { ...LIVREE, id: 5, nomClient: 'Client E', remise: 'parea', etat: 'remise' }

  it('R11, R12 : compte les parts à préparer, puis ce qui reste à remettre par trajet', async () => {
    await ouvrir(json([PAREA, LIVREE, ANNULEE, REMISE, RETIREE, { ...LIVREE, id: 6 }]))

    expect(recapitulatif()).toEqual([
      'Vendredi 8 janvier',
      '5 commandes, 11 parts',
      'À préparer : 8 avec riz, 3 sans riz',
      '3 à remettre',
      'Retrait à Maroe',
      'Reste 1 commande : 1 avec riz',
      'Livraison vers Fare',
      'Reste 2 commandes : 4 avec riz, 2 sans riz',
      'Livraison vers Parea',
      'Tout est remis.',
      'Commandes annulées',
    ])
  })

  it('ne montre ni trajet vide, ni formule que personne n’a commandée', async () => {
    await ouvrir(json([RETIREE]))

    expect(recapitulatif().slice(2)).toEqual([
      'À préparer : 1 avec riz',
      '1 à remettre',
      'Retrait à Maroe',
      'Reste 1 commande : 1 avec riz',
    ])
  })

  it('R12 : une remise ne change pas ce qu’il faut préparer, une annulation oui', async () => {
    const remise = { ...LIVREE, etat: 'remise' }
    await ouvrir(json([LIVREE, RETIREE]), json([remise, RETIREE]), json([remise, { ...RETIREE, etat: 'annulee' }]))

    fireEvent.click(boutonDe('Client A', 'Remise'))
    await screen.findByText('Tout est remis.')
    expect(recapitulatif()).toContain('À préparer : 3 avec riz, 1 sans riz')

    fireEvent.click(bouton('Annuler'))
    fireEvent.click(bouton('Oui, annuler'))
    await screen.findByRole('heading', { name: 'Commandes annulées' })
    expect(recapitulatif()).toContain('À préparer : 2 avec riz, 1 sans riz')
    expect(screen.queryByRole('heading', { name: 'Retrait à Maroe' })).toBeNull()
  })

  it('range une nouvelle commande dans son trajet, à la suite des autres', async () => {
    const nouvelle = { ...RETIREE, id: 8, nomClient: 'Client F' }
    await ouvrir(json([RETIREE, LIVREE]), json([RETIREE, LIVREE, nouvelle]))

    await revenirSurLaPage()

    await screen.findByRole('heading', { name: /Client F/ })
    const [maroe] = screen.getAllByRole('list')
    expect(within(maroe!).getAllByRole('listitem').map((ligne) => lignes(ligne)[0])).toEqual([
      'Client B À remettre',
      'Client F À remettre',
    ])
  })
})

describe('La page des commandes revient au premier plan', () => {
  it('montre les commandes arrivées entre-temps', async () => {
    const { appels } = await ouvrir(json([LIVREE]), json([LIVREE, RETIREE]))

    await revenirSurLaPage()

    expect(await screen.findByRole('heading', { name: /Client B/ })).toBeTruthy()
    expect(appels).toHaveBeenCalledTimes(2)
  })

  it('R14 : ramène à la connexion si la session a été fermée', async () => {
    const { fermee } = await ouvrir(json([LIVREE]), EXPIREE())

    await revenirSurLaPage()

    await waitFor(() => expect(fermee).toHaveBeenCalledOnce())
  })

  it('sans réseau, garde les commandes et dit qu’elles ne sont peut-être plus à jour', async () => {
    await ouvrir(json([LIVREE]), COUPURE)

    await revenirSurLaPage()

    expect((await screen.findByRole('alert')).textContent).toMatch(/^Cette liste n’est peut-être plus à jour/)
    expect(screen.getByRole('heading', { name: /Client A/ })).toBeTruthy()
  })

  it('ignore une réponse plus ancienne, arrivée en retard', async () => {
    let repondre = (_reponse: Response) => {}
    const lente = new Promise<Response>((resoudre) => (repondre = resoudre))
    await ouvrir(json([]), lente, json([LIVREE, RETIREE]))
    await revenirSurLaPage()
    await revenirSurLaPage()
    await screen.findByRole('heading', { name: /Client B/ })

    await act(async () => repondre(json([LIVREE])))

    expect(screen.getByRole('heading', { name: /Client B/ })).toBeTruthy()
  })
})

describe('Marquer une commande remise', () => {
  const REFUS = () => json({ code: 'COMMANDE_ANNULEE', message: 'Cette commande a été annulée.' }, 409)

  it('marque la commande sans quitter la liste, puis corrige une erreur', async () => {
    const { appels } = await ouvrir(json([LIVREE]), json([{ ...LIVREE, etat: 'remise' }]), json([LIVREE]))

    // Un second appui trop rapide n'envoie rien de plus.
    const remise = bouton('Remise')
    fireEvent.click(remise)
    expect(remise.textContent).toBe('Envoi…')
    fireEvent.click(remise)

    // Le nom reçoit le focus, pas le bouton qui corrige : un appui de trop ne défait rien.
    await waitFor(() => expect(document.activeElement!.textContent).toBe('Client A Remise'))
    expect(screen.getByText('Tout est remis.')).toBeTruthy()
    fireEvent.click(bouton('Remettre en attente'))

    await waitFor(() => expect(document.activeElement!.textContent).toBe('Client A À remettre'))
    expect(appels.mock.calls.slice(1)).toMatchObject([
      ['/api/gestion/commandes/1/remise', { method: 'POST' }],
      ['/api/gestion/commandes/1/attente', { method: 'POST' }],
    ])
  })

  it('n’agit que sur une commande à la fois', async () => {
    const { appels } = await ouvrir(json([LIVREE, RETIREE]), new Promise<Response>(() => {}))
    const [premier, second] = screen.getAllByRole('button', { name: 'Remise' })

    fireEvent.click(premier!)
    fireEvent.click(second!)

    expect(second!.getAttribute('aria-disabled')).toBe('true')
    expect(appels).toHaveBeenCalledTimes(2)
  })

  it('R12 : ne propose rien pour une commande annulée', async () => {
    await ouvrir(json([ANNULEE]))

    expect(within(screen.getByRole('listitem')).queryByRole('button')).toBeNull()
  })

  it('R12 : dit que le client vient d’annuler, et relit la liste', async () => {
    await ouvrir(json([LIVREE, RETIREE]), REFUS(), json([RETIREE, { ...LIVREE, etat: 'annulee' }]))

    fireEvent.click(boutonDe('Client A', 'Remise'))

    await waitFor(() => expect(document.activeElement!.textContent).toBe('Client A : cette commande a été annulée.'))
    expect(await screen.findByRole('heading', { name: 'Commandes annulées' })).toBeTruthy()
  })

  it('après une coupure, dit que ce n’est peut-être pas passé, puis réessaie', async () => {
    await ouvrir(json([LIVREE]), COUPURE, json([{ ...LIVREE, etat: 'remise' }]))
    fireEvent.click(bouton('Remise'))
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Ce n’est peut-être pas passé/)

    fireEvent.click(bouton('Remise'))

    expect(await screen.findByRole('button', { name: 'Remettre en attente' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('après une coupure, une liste relue donne la réponse : le message disparaît', async () => {
    await ouvrir(json([LIVREE]), COUPURE, json([{ ...LIVREE, etat: 'remise' }]))
    fireEvent.click(bouton('Remise'))
    await screen.findByRole('alert')

    await revenirSurLaPage()

    expect(await screen.findByRole('button', { name: 'Remettre en attente' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('une lecture commencée avant le geste ne l’efface pas', async () => {
    let repondre = (_reponse: Response) => {}
    const lente = new Promise<Response>((resoudre) => (repondre = resoudre))
    await ouvrir(json([LIVREE]), lente, json([{ ...LIVREE, etat: 'remise' }]))
    await revenirSurLaPage()
    fireEvent.click(bouton('Remise'))
    await screen.findByRole('button', { name: 'Remettre en attente' })

    await act(async () => repondre(json([LIVREE])))

    expect(bouton('Remettre en attente')).toBeTruthy()
  })

  it('une liste lue pendant le geste est ignorée : après une coupure, réessayer ne le défait pas', async () => {
    let couper = (_erreur: Error) => {}
    const lent = new Promise<Response>((_resoudre, rejeter) => (couper = rejeter))
    const { appels } = await ouvrir(json([LIVREE]), lent, json([{ ...LIVREE, etat: 'remise' }]))
    fireEvent.click(bouton('Remise'))
    await revenirSurLaPage()
    await act(async () => couper(COUPURE))
    expect(screen.getByRole('alert').textContent).toMatch(/^Ce n’est peut-être pas passé/)

    fireEvent.click(within(screen.getByRole('listitem')).getAllByRole('button')[0]!)

    expect(appels.mock.lastCall![0]).toBe('/api/gestion/commandes/1/remise')
  })

  it('R14 : une lecture dépassée par le geste dit quand même que la session a expiré', async () => {
    let repondre = (_reponse: Response) => {}
    const lente = new Promise<Response>((resoudre) => (repondre = resoudre))
    const { fermee } = await ouvrir(json([LIVREE]), lente, json([{ ...LIVREE, etat: 'remise' }]))
    await revenirSurLaPage()
    fireEvent.click(bouton('Remise'))
    await screen.findByRole('button', { name: 'Remettre en attente' })

    await act(async () => repondre(EXPIREE()))

    expect(fermee).toHaveBeenCalledOnce()
  })

  it('R14 : ramène à la connexion si la session a expiré', async () => {
    const { fermee } = await ouvrir(json([LIVREE]), EXPIREE())

    fireEvent.click(bouton('Remise'))

    await waitFor(() => expect(fermee).toHaveBeenCalledOnce())
  })

  it('traite une réponse illisible comme une erreur', async () => {
    vi.stubGlobal('fetch', async () => json([{ ...LIVREE, etat: 'perdue' }]))

    expect(await agirSurCommande(1, 'remise')).toEqual({ etat: 'erreur' })
  })
})

describe('Annuler une commande pour un client', () => {
  const QUESTION = 'Annuler la commande de Client A ? C’est définitif, et ses parts seront rendues.'
  const ANNULATION = ['/api/gestion/commandes/1/annulation', { method: 'POST' }]

  it('demande d’abord, et « Non » ne change rien', async () => {
    const { appels } = await ouvrir(json([LIVREE]))

    fireEvent.click(bouton('Annuler'))

    expect(document.activeElement!.textContent).toBe(QUESTION)
    expect(screen.queryByRole('button', { name: 'Remise' })).toBeNull()
    fireEvent.click(bouton('Non'))
    expect(document.activeElement).toBe(bouton('Annuler'))
    expect(appels).toHaveBeenCalledOnce()
  })

  it('R12 : annule une seule fois, et range la commande avec les annulées', async () => {
    const { appels } = await ouvrir(json([LIVREE, RETIREE]), json([{ ...LIVREE, etat: 'annulee' }, RETIREE]))
    fireEvent.click(boutonDe('Client A', 'Annuler'))

    const oui = bouton('Oui, annuler')
    fireEvent.click(oui)
    expect(oui.textContent).toBe('Envoi…')
    expect(screen.queryByRole('button', { name: 'Non' })).toBeNull()
    fireEvent.click(oui)

    await waitFor(() => expect(document.activeElement!.textContent).toBe('Client A Annulée'))
    expect(screen.getByText(/^1.commande, 1.part$/)).toBeTruthy()
    expect(appels.mock.calls.slice(1)).toMatchObject([ANNULATION])
  })

  it('ne propose pas d’annuler une commande remise', async () => {
    await ouvrir(json([REMISE]))

    expect(screen.queryByRole('button', { name: 'Annuler' })).toBeNull()
  })

  it('R12 : après une coupure, réessaie la même annulation, sans proposer d’y renoncer', async () => {
    const { appels } = await ouvrir(json([LIVREE]), COUPURE, json([{ ...LIVREE, etat: 'annulee' }]))
    fireEvent.click(bouton('Annuler'))
    fireEvent.click(bouton('Oui, annuler'))
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Ce n’est peut-être pas passé/)
    expect(screen.queryByRole('button', { name: 'Non' })).toBeNull()

    fireEvent.click(bouton('Réessayer'))

    expect(await screen.findByRole('heading', { name: 'Commandes annulées' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(appels.mock.calls.slice(1)).toMatchObject([ANNULATION, ANNULATION])
  })

  it('une remise perdue ne passe pas pour une annulation à réessayer', async () => {
    await ouvrir(json([LIVREE]), COUPURE)
    fireEvent.click(bouton('Remise'))
    await screen.findByRole('alert')

    fireEvent.click(bouton('Annuler'))

    expect(bouton('Oui, annuler')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    // La remise reste incertaine : renoncer à annuler ne la confirme pas.
    fireEvent.click(bouton('Non'))
    expect(screen.getByRole('alert')).toBeTruthy()
  })

  it('après deux réponses perdues de suite, chaque commande garde son message jusqu’à une liste relue', async () => {
    const relue = json([{ ...LIVREE, etat: 'annulee' }, RETIREE])
    const { appels } = await ouvrir(json([LIVREE, RETIREE]), COUPURE, COUPURE, COUPURE, relue)
    fireEvent.click(boutonDe('Client A', 'Annuler'))
    fireEvent.click(bouton('Oui, annuler'))
    await screen.findByRole('alert')

    fireEvent.click(bouton('Remise'))

    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2))
    // Rouvrir la question reprend l'annulation perdue.
    fireEvent.click(boutonDe('Client A', 'Annuler'))
    fireEvent.click(bouton('Réessayer'))
    await waitFor(() => expect(bouton('Réessayer')).toBeTruthy())
    expect(appels.mock.lastCall).toMatchObject(ANNULATION)
    await revenirSurLaPage()
    expect(await screen.findByRole('heading', { name: 'Client A Annulée' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('agir sur une autre commande ferme la question', async () => {
    await ouvrir(json([LIVREE, RETIREE]), new Promise<Response>(() => {}))
    fireEvent.click(boutonDe('Client A', 'Annuler'))

    fireEvent.click(bouton('Remise'))

    expect(screen.queryByText(QUESTION)).toBeNull()
    expect(screen.getAllByText('Envoi…')).toHaveLength(1)
  })

  it('dit que la commande vient d’être remise, et relit la liste', async () => {
    const refus = { code: 'COMMANDE_REMISE', message: 'Cette commande est déjà remise.' }
    await ouvrir(json([LIVREE]), json(refus, 409), json([{ ...LIVREE, etat: 'remise' }]))
    fireEvent.click(bouton('Annuler'))
    fireEvent.click(bouton('Oui, annuler'))

    await waitFor(() => expect(document.activeElement!.textContent).toBe('Client A : cette commande est déjà remise.'))
    expect(await screen.findByRole('button', { name: 'Remettre en attente' })).toBeTruthy()
  })

  it('R14 : ramène à la connexion si la session a expiré', async () => {
    const { fermee } = await ouvrir(json([LIVREE]), EXPIREE())
    fireEvent.click(bouton('Annuler'))
    fireEvent.click(bouton('Oui, annuler'))

    await waitFor(() => expect(fermee).toHaveBeenCalledOnce())
  })

  it('R15 : pose la question sans le nom du client', async () => {
    await ouvrir(json([{ ...LIVREE, nomClient: null }]))

    fireEvent.click(bouton('Annuler'))

    expect(document.activeElement!.textContent).toMatch(/^Annuler cette commande \?/)
  })
})
