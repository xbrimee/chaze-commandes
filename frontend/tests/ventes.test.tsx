import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Ventes } from '../src/Ventes.tsx'

const OUVERTE = {
  id: 1,
  plat: 'Porc au caramel',
  dateVente: '2027-01-08',
  dateLimite: '2027-01-07T06:00:00.000Z',
  etat: 'ouverte',
  partsTotal: 20,
  partsRestantes: 12,
  limitePassee: false,
}
const PREPAREE = { ...OUVERTE, id: 2, plat: 'Poulet citron', etat: 'preparee', partsRestantes: 20 }
const FERMEE = { ...OUVERTE, etat: 'fermee' }

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })
const EXPIREE = () => json({ code: 'CONNEXION_REQUISE', message: 'Connectez-vous pour continuer.' }, 401)
const COUPURE = new TypeError('Failed to fetch')

const bouton = (name: string) => screen.getByRole('button', { name })

/** Affiche les ventes. La première réponse est la liste, les suivantes pour ce qui est touché. */
async function ouvrir(...reponses: (Response | Error | Promise<Response>)[]) {
  const appels = vi.fn<typeof fetch>()
  for (const reponse of reponses) {
    if (reponse instanceof Error) appels.mockRejectedValueOnce(reponse)
    else appels.mockReturnValueOnce(Promise.resolve(reponse))
  }
  vi.stubGlobal('fetch', appels)
  const fermee = vi.fn()
  render(<Ventes fermee={fermee} />)
  await waitFor(() => expect(fermee.mock.calls.length || !screen.queryByText('Chargement…')).toBeTruthy())
  return { appels, fermee }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('La liste des ventes', () => {
  it('R02, R04 : montre chaque vente, son état, ses parts et sa date limite, dans l’ordre reçu', async () => {
    // Un ordre différent des dates : c'est le serveur qui trie. La limite ne dépend pas de l'état.
    await ouvrir(
      json([
        OUVERTE,
        { ...PREPAREE, dateVente: '2027-01-15', limitePassee: true },
        { ...FERMEE, id: 3, dateVente: '2027-01-01', partsRestantes: 1 },
      ]),
    )

    const textes = screen.getAllByRole('listitem').map((vente) =>
      [...vente.querySelectorAll('h3, p')].map((ligne) => ligne.textContent!.replaceAll('\u00a0', ' ')),
    )
    const limite = 'mercredi 6 janvier, 20 h'
    expect(textes).toEqual([
      ['Porc au caramel Ouverte', 'Vendredi 8 janvier', 'Reste 12 parts sur 20', `Date limite : ${limite}`],
      ['Poulet citron Préparée', 'Vendredi 15 janvier', 'Reste 20 parts sur 20', `Date limite passée : ${limite}`],
      ['Porc au caramel Fermée', 'Vendredi 1 janvier', 'Reste 1 part sur 20', `Date limite : ${limite}`],
    ])
  })

  it('dit quand il n’y a aucune vente', async () => {
    await ouvrir(json([]))

    expect(screen.getByText('Aucune vente pour le moment.')).toBeTruthy()
  })

  it.each([
    ['sans réseau', COUPURE],
    ['en panne', json({ code: 'ERREUR_INTERNE', message: 'Un problème est survenu.' }, 500)],
    ['avec un état inconnu', json([{ ...OUVERTE, etat: 'perdue' }])],
    ['avec un mois qui n’existe pas', json([{ ...OUVERTE, dateVente: '2027-13-01' }])],
    ['avec un 30 février', json([{ ...OUVERTE, dateVente: '2027-02-30' }])],
  ])('propose de réessayer %s', async (_cas, reponse) => {
    await ouvrir(reponse, json([OUVERTE]))
    expect(screen.getByRole('alert').textContent).toMatch(/^Les ventes n’ont pas pu être chargées/)

    fireEvent.click(bouton('Réessayer'))

    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Les ventes' }))
    expect(await screen.findByRole('heading', { name: /Porc au caramel/ })).toBeTruthy()
  })

  it('R14 : ramène à la connexion si la session a expiré', async () => {
    const { fermee } = await ouvrir(EXPIREE())

    expect(fermee).toHaveBeenCalledTimes(1)
  })
})
