import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PageCommande } from '../src/PageCommande.tsx'

const JETON = '9b2e6f1c-7d4a-4e8b-a3c5-1f0d2e3b4c5a'

const COMMANDE = {
  jeton: JETON,
  etat: 'enregistree',
  remise: 'fare',
  lignes: [
    { formuleId: 1, nom: 'avec riz', quantite: 2, prixUnitaireXpf: 1000 },
    { formuleId: 2, nom: 'sans riz', quantite: 1, prixUnitaireXpf: 1300 },
  ],
  fraisLivraisonXpf: 0,
  totalXpf: 3300,
  annulable: true,
  vente: { plat: 'Porc au caramel', dateVente: '2027-01-08', dateLimite: '2027-01-07T06:00:00.000Z' },
}

const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })

/** Remplace fetch : chaque appel reçoit la réponse suivante, ou échoue comme sans réseau. */
function repondre(...reponses: (Response | Error)[]) {
  const appels = vi.fn<typeof fetch>()
  for (const reponse of reponses) {
    if (reponse instanceof Error) appels.mockRejectedValueOnce(reponse)
    else appels.mockResolvedValueOnce(reponse)
  }
  vi.stubGlobal('fetch', appels)
  return appels
}

const texte = (contenu: string | RegExp) => screen.getByText(contenu)

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('La page d’une commande', () => {
  it('annonce le chargement tant que la commande n’est pas arrivée', () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}))

    render(<PageCommande jeton={JETON} />)

    expect(screen.getByRole('status').textContent).toBe('Chargement de votre commande…')
  })

  it('R18 : montre le plat, le jour, les parts et le total enregistrés', async () => {
    const appels = repondre(json(COMMANDE))

    render(<PageCommande jeton={JETON} />)

    expect(await screen.findByRole('heading', { level: 1, name: 'Porc au caramel' })).toBeTruthy()
    expect(appels.mock.calls[0]![0]).toBe(`/api/commandes/${JETON}`)
    expect(texte('Votre commande est enregistrée.')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Vendredi 8 janvier')
    expect(texte('2 avec riz, 1 sans riz')).toBeTruthy()
    expect(texte('À payer à la livraison')).toBeTruthy()
    expect(texte(/^3\s300\sF$/)).toBeTruthy()
  })

  it.each([
    ['R11 : un retrait se paie sur place', { remise: 'maroe' }, 'Retrait à Maroe', 'À payer sur place'],
    ['R11 : une livraison offerte', {}, 'Livraison vers Fare, offerte', 'À payer à la livraison'],
    [
      'R11 : une livraison et ses frais',
      { remise: 'parea', fraisLivraisonXpf: 100 },
      /^Livraison vers Parea, 100\sF$/,
      'À payer à la livraison',
    ],
  ])('%s', async (_cas, valeurs, remise, paiement) => {
    repondre(json({ ...COMMANDE, ...valeurs }))

    render(<PageCommande jeton={JETON} />)

    expect(await screen.findByText(remise)).toBeTruthy()
    expect(texte(paiement)).toBeTruthy()
  })

  it.each([
    ['remise', 'Votre commande vous a été remise.'],
    ['annulee', 'Commande annulée : vos parts sont rendues, vous n’avez rien à payer.'],
  ] as const)('dit qu’une commande %s n’est plus à payer', async (etat, phrase) => {
    repondre(json({ ...COMMANDE, etat }))

    render(<PageCommande jeton={JETON} />)

    expect(await screen.findByText(phrase)).toBeTruthy()
    expect(screen.queryByText(/^À payer/)).toBeNull()
    expect(texte('Total')).toBeTruthy()
  })

  it('explique qu’un lien inconnu ne mène à aucune commande', async () => {
    repondre(json({ code: 'COMMANDE_INCONNUE', message: 'Cette commande n’existe pas.' }, 404))

    render(<PageCommande jeton={JETON} />)

    expect(await screen.findByRole('heading', { level: 1, name: 'Commande introuvable' })).toBeTruthy()
    expect(texte('Vérifiez le lien : il est peut-être incomplet.')).toBeTruthy()
  })

  it('sans réseau, propose de réessayer, puis montre la commande', async () => {
    const appels = repondre(new TypeError('Failed to fetch'), json(COMMANDE))

    render(<PageCommande jeton={JETON} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }))

    // Le titre reçoit le focus : un lecteur d'écran annonce la commande enfin chargée.
    const titre = await screen.findByRole('heading', { level: 1, name: 'Porc au caramel' })
    await waitFor(() => expect(document.activeElement).toBe(titre))
    expect(appels).toHaveBeenCalledTimes(2)
  })
})
