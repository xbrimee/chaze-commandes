import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
  formules: [{ id: 1, nom: 'avec riz', prixXpf: 1000 }],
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
  it('R11, R18 : montre chaque commande, dans l’ordre reçu, avec ce qu’il faut pour la servir', async () => {
    const { appels } = await ouvrir(json([REMISE, LIVREE, RETIREE]))

    expect(appels.mock.calls[0]![0]).toBe('/api/gestion/ventes/7/commandes')
    expect(screen.getAllByRole('listitem').map(lignes)).toEqual([
      ['Client C Remise', '1 avec riz', 'Retrait à Maroe', 'Total : 1 000 F', '89 00 00 02'],
      [
        'Client A À remettre',
        '2 avec riz, 1 sans riz',
        'Livraison vers Fare : Portail bleu',
        'À encaisser : 3 300 F',
        '87 00 00 01',
      ],
      ['Client B À remettre', '1 avec riz', 'Retrait à Maroe', 'À encaisser : 1 000 F', '89 00 00 02'],
    ])
    expect(screen.getByRole('link', { name: /87.00.00.01/ }).getAttribute('href')).toBe('tel:+68987000001')
  })

  it('R12 : met les annulées à part, sans les compter', async () => {
    await ouvrir(json([ANNULEE, LIVREE, REMISE]))

    expect(screen.getByText(/^2.commandes, 4.parts$/)).toBeTruthy()
    expect(screen.getByText('1 à remettre')).toBeTruthy()
    const [servies, annulees] = screen.getAllByRole('list')
    expect(within(servies!).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('heading', { name: 'Commandes annulées' })).toBeTruthy()
    // Ni somme à encaisser, ni endroit où livrer : il n'y a plus rien à faire.
    expect(lignes(annulees!)).toEqual(['Client D', '2 avec riz, 1 sans riz', '87 00 00 01'])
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
      'Livraison vers Fare',
      'À encaisser : 3 300 F',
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
