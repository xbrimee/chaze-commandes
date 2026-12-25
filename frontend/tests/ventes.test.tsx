import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Brouillon } from '../src/NouvelleVente.tsx'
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
  livraison: { fraisXpf: 100, offerteDes: 3 },
  formules: [{ id: 1, nom: 'avec riz', prixXpf: 1000 }],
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
  function Page() {
    const [saisie, modifier] = useState<Brouillon | null>(null)
    return <Ventes saisie={saisie} modifier={modifier} fermee={fermee} />
  }
  render(<Page />)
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

describe('Ouvrir, fermer et supprimer une vente', () => {
  it.each([
    ['Ouvrir', PREPAREE, 'POST', '/2/ouverture', 'La vente est ouverte : les clients peuvent commander.'],
    ['Rouvrir', FERMEE, 'POST', '/1/ouverture', 'La vente est rouverte : les clients la voient de nouveau.'],
    ['Fermer', OUVERTE, 'POST', '/1/fermeture', 'La vente est fermée. Ses commandes sont gardées.'],
    ['Supprimer', PREPAREE, 'DELETE', '/2', 'La vente est supprimée.'],
  ])('R05 : « %s » demande une confirmation, puis montre la liste à jour', async (geste, vente, method, chemin, faite) => {
    const { appels } = await ouvrir(json([vente]), json([]))

    fireEvent.click(bouton(geste))
    expect(document.activeElement!.textContent).toMatch(new RegExp(`^${geste} cette vente ?`))
    expect(appels).toHaveBeenCalledTimes(1)
    // Un second appui trop rapide n'envoie rien de plus.
    const oui = bouton(`Oui, ${geste.toLowerCase()}`)
    fireEvent.click(oui)
    fireEvent.click(oui)

    await waitFor(() => expect(document.activeElement!.textContent).toBe(faite))
    expect(screen.getByText('Aucune vente pour le moment.')).toBeTruthy()
    expect(appels).toHaveBeenCalledTimes(2)
    expect(appels.mock.calls[1]).toMatchObject([`/api/gestion/ventes${chemin}`, { method }])
  })

  it.each([
    ['préparée', PREPAREE, ['Ouvrir', 'Supprimer']],
    ['ouverte', OUVERTE, ['Voir les commandes', 'Fermer']],
    ['fermée', FERMEE, ['Voir les commandes', 'Rouvrir']],
    ['préparée, limite passée', { ...PREPAREE, limitePassee: true }, ['Supprimer']],
    ['fermée, limite passée', { ...FERMEE, limitePassee: true }, ['Voir les commandes']],
  ])('R04 : ne propose que ce qui est possible pour une vente %s', async (_cas, vente, attendus) => {
    await ouvrir(json([vente]))

    const boutons = within(screen.getByRole('listitem')).queryAllByRole('button')
    expect(boutons.map(({ textContent }) => textContent)).toEqual(attendus)
  })

  it('ne change rien après « Non », et rend le focus au bouton touché', async () => {
    const { appels } = await ouvrir(json([PREPAREE]))

    fireEvent.click(bouton('Supprimer'))
    fireEvent.click(bouton('Non'))

    expect(document.activeElement).toBe(bouton('Supprimer'))
    expect(appels).toHaveBeenCalledTimes(1)
  })

  it('R05 : montre le refus du serveur, et relit la liste', async () => {
    const message = 'Une autre vente est ouverte : fermez-la avant.'
    const refus = json({ code: 'VENTE_DEJA_OUVERTE', message }, 409)
    await ouvrir(json([PREPAREE]), refus, json([PREPAREE, OUVERTE]))

    fireEvent.click(bouton('Ouvrir'))
    fireEvent.click(bouton('Oui, ouvrir'))

    await waitFor(() => expect(document.activeElement!.textContent).toBe(message))
    expect(await screen.findByRole('button', { name: 'Fermer' })).toBeTruthy()
    expect(document.activeElement!.textContent).toBe(message)
  })

  it('prépare une vente à partir de la dernière, puis la montre dans la liste', async () => {
    const { appels } = await ouvrir(json([FERMEE]), json({ id: 2 }, 201), json([PREPAREE, FERMEE]))

    fireEvent.click(bouton('Préparer une vente'))
    expect(screen.getByLabelText<HTMLInputElement>('Nombre de parts').value).toBe('20')
    fireEvent.click(bouton('Préparer la vente'))

    await waitFor(() => expect(document.activeElement!.textContent).toMatch(/^La vente est préparée/))
    expect(await screen.findByRole('heading', { name: 'Poulet citron Préparée' })).toBeTruthy()
    expect(appels).toHaveBeenCalledTimes(3)
  })

  it('revient à la liste, relue, sans rien envoyer', async () => {
    const { appels } = await ouvrir(json([]), json([]))
    fireEvent.click(bouton('Préparer une vente'))

    fireEvent.click(bouton('Les ventes'))

    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Les ventes' }))
    expect(await screen.findByText('Aucune vente pour le moment.')).toBeTruthy()
    expect(appels.mock.calls.every(([, options]) => options?.method !== 'POST')).toBe(true)
  })

  it('ouvre les commandes d’une vente, puis revient à la liste, relue', async () => {
    const { appels } = await ouvrir(json([PREPAREE, OUVERTE]), json([]), json([FERMEE]))

    fireEvent.click(bouton('Voir les commandes'))
    expect(await screen.findByText('Aucune commande pour le moment.')).toBeTruthy()
    fireEvent.click(bouton('Les ventes'))

    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Les ventes' }))
    expect(await screen.findByRole('button', { name: 'Rouvrir' })).toBeTruthy()
    expect(appels.mock.calls.map(([adresse]) => adresse)).toEqual([
      '/api/gestion/ventes',
      '/api/gestion/ventes/1/commandes',
      '/api/gestion/ventes',
    ])
  })

  it('R05 : après un refus, prévient aussi si la liste n’a pas pu être relue', async () => {
    const message = 'Une autre vente est ouverte : fermez-la avant.'
    await ouvrir(json([PREPAREE]), json({ code: 'VENTE_DEJA_OUVERTE', message }, 409), COUPURE, json([OUVERTE]))
    fireEvent.click(bouton('Ouvrir'))
    fireEvent.click(bouton('Oui, ouvrir'))

    expect((await screen.findByRole('alert')).textContent).toMatch(/^Les ventes n’ont pas pu être chargées/)
    expect(screen.getByText(message)).toBeTruthy()
    fireEvent.click(bouton('Réessayer'))

    expect(await screen.findByRole('button', { name: 'Fermer' })).toBeTruthy()
  })

  it('annonce une suppression réussie, même si sa première réponse s’est perdue', async () => {
    const inconnue = json({ code: 'VENTE_INCONNUE', message: 'Cette vente n’existe pas, ou plus.' }, 404)
    await ouvrir(json([PREPAREE]), COUPURE, inconnue, json([]))
    fireEvent.click(bouton('Supprimer'))
    fireEvent.click(bouton('Oui, supprimer'))
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }))

    await waitFor(() => expect(document.activeElement!.textContent).toBe('La vente est supprimée.'))
    expect(await screen.findByText('Aucune vente pour le moment.')).toBeTruthy()
  })

  it('après une coupure, propose de réessayer sans dire que rien n’a changé', async () => {
    await ouvrir(json([OUVERTE]), COUPURE, json([FERMEE]))
    fireEvent.click(bouton('Fermer'))
    fireEvent.click(bouton('Oui, fermer'))

    expect((await screen.findByRole('alert')).textContent).toMatch(/^Ce n’est peut-être pas passé/)
    expect(screen.queryByRole('button', { name: 'Non' })).toBeNull()
    fireEvent.click(bouton('Réessayer'))

    expect(await screen.findByRole('button', { name: 'Rouvrir' })).toBeTruthy()
  })

  it('R14 : ramène à la connexion si la session expire avant l’action', async () => {
    const { fermee } = await ouvrir(json([OUVERTE]), EXPIREE())
    fireEvent.click(bouton('Fermer'))
    fireEvent.click(bouton('Oui, fermer'))

    await waitFor(() => expect(fermee).toHaveBeenCalledTimes(1))
  })
})
