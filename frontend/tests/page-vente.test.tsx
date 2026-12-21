import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PageVente } from '../src/PageVente.tsx'
import type { Vente } from '../src/vente.ts'

const VENTE: Vente = {
  plat: 'Porc au caramel',
  dateVente: '2027-01-08',
  dateLimite: '2027-01-07T06:00:00.000Z',
  partsRestantes: 12,
  formules: [
    { id: 1, nom: 'avec riz', prixXpf: 1000 },
    { id: 2, nom: 'sans riz', prixXpf: 1300 },
  ],
  livraison: { fraisXpf: 100, offerteDes: 3 },
  commandesOuvertes: true,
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

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('La page de la vente', () => {
  it('annonce le chargement tant que la vente n’est pas arrivée', () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}))

    render(<PageVente />)

    expect(screen.getByRole('status').textContent).toBe('Chargement de la vente…')
  })

  it('R03 : affiche le plat, le jour et chaque formule avec son prix', async () => {
    const appels = repondre(json(VENTE))

    render(<PageVente />)

    expect(await screen.findByRole('heading', { level: 1, name: 'Porc au caramel' })).toBeDefined()
    expect(appels).toHaveBeenCalledWith('/api/vente')
    expect(screen.getByText('Vendredi 8 janvier')).toBeDefined()
    const [avecRiz, sansRiz] = screen.getAllByRole('listitem')
    expect(within(avecRiz!).getByText('Avec riz')).toBeDefined()
    expect(within(avecRiz!).getByText('1 000 F')).toBeDefined()
    expect(within(sansRiz!).getByText('Sans riz')).toBeDefined()
    expect(within(sansRiz!).getByText('1 300 F')).toBeDefined()
  })

  it('R04 : donne les parts restantes et la date limite en heure de Tahiti', async () => {
    repondre(json(VENTE))

    render(<PageVente />)

    expect(await screen.findByRole('button', { name: 'Commander' })).toBeDefined()
    expect(screen.getByText('12 parts restantes')).toBeDefined()
    expect(screen.getByText('Commandes jusqu’au mercredi 6 janvier, 20 h.')).toBeDefined()
  })

  it('R11 : dit que le retrait est gratuit, et le prix de la livraison', async () => {
    repondre(json(VENTE))

    render(<PageVente />)

    expect(await screen.findByText('À emporter uniquement. Retrait gratuit à Maroe.')).toBeDefined()
    expect(screen.getByText('Livraison vers Fare et Parea : 100 F, offerte dès 3 parts.')).toBeDefined()
  })

  it('R04 : sans bouton Commander quand la date limite est passée', async () => {
    repondre(json({ ...VENTE, commandesOuvertes: false }))

    render(<PageVente />)

    expect(
      await screen.findByText('Les commandes sont fermées depuis le mercredi 6 janvier, 20 h.'),
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Commander' })).toBeNull()
  })

  it('R04 : dit que tout est pris quand il ne reste plus de part', async () => {
    repondre(json({ ...VENTE, partsRestantes: 0, commandesOuvertes: false }))

    render(<PageVente />)

    expect(await screen.findByText('Toutes les parts sont prises.')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Commander' })).toBeNull()
  })

  it('le dit quand aucune vente n’est ouverte', async () => {
    repondre(json({ code: 'AUCUNE_VENTE', message: "Aucune vente n'est ouverte pour le moment." }, 404))

    render(<PageVente />)

    expect(await screen.findByRole('heading', { name: 'Aucune vente en ce moment' })).toBeDefined()
  })

  it('le dit quand le serveur échoue', async () => {
    repondre(json({ code: 'ERREUR_INTERNE', message: 'Erreur.' }, 500))

    render(<PageVente />)

    expect(await screen.findByRole('heading', { name: 'La vente n’a pas pu être chargée' })).toBeDefined()
  })

  it.each([
    ['rien', null],
    ['une vente sans formules', { ...VENTE, formules: undefined }],
    ['une date limite illisible', { ...VENTE, dateLimite: 'demain' }],
    ['un jour de vente « infinity »', { ...VENTE, dateVente: 'infinity' }],
    ['une livraison sans prix', { ...VENTE, livraison: { offerteDes: 3 } }],
  ])('propose de réessayer quand le serveur renvoie %s', async (_nom, corps) => {
    repondre(json(corps))

    render(<PageVente />)

    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeDefined()
  })

  it('propose de réessayer sans réseau, puis affiche la vente', async () => {
    const appels = repondre(new TypeError('Failed to fetch'), json(VENTE))

    render(<PageVente />)
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Porc au caramel' })).toBeDefined()
    expect(appels).toHaveBeenCalledTimes(2)
  })
})

describe('Choisir ses parts', () => {
  const bouton = (nom: string) => screen.getByRole('button', { name: nom })

  it('R09 : « Commander » montre le total des parts choisies', async () => {
    repondre(json(VENTE))
    render(<PageVente />)
    await screen.findByRole('heading', { level: 1 })

    fireEvent.click(bouton('Ajouter une part avec riz'))
    fireEvent.click(bouton('Ajouter une part avec riz'))
    fireEvent.click(bouton('Ajouter une part sans riz'))

    expect(screen.getByRole('status', { name: 'Parts avec riz' }).textContent).toBe('2')
    expect(screen.getByRole('button', { name: /^Commander/ }).textContent).toMatch(/3\s300\sF/)
  })

  it('R06 : sans part choisie, « Commander » explique qu’il en faut une', async () => {
    repondre(json(VENTE))
    render(<PageVente />)

    fireEvent.click(await screen.findByRole('button', { name: 'Commander' }))

    expect(screen.getByRole('alert').textContent).toBe('Choisissez au moins une part.')
  })

  it('R06 : le message disparaît dès qu’une part est choisie', async () => {
    repondre(json(VENTE))
    render(<PageVente />)
    fireEvent.click(await screen.findByRole('button', { name: 'Commander' }))

    fireEvent.click(bouton('Ajouter une part sans riz'))

    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('R06 : « − » est bloqué à 0 part', async () => {
    repondre(json(VENTE))
    render(<PageVente />)
    await screen.findByRole('heading', { level: 1 })

    expect(bouton('Retirer une part avec riz').hasAttribute('disabled')).toBe(true)
  })

  it('R07 : « + » est bloqué quand toutes les parts restantes sont choisies', async () => {
    repondre(json({ ...VENTE, partsRestantes: 2 }))
    render(<PageVente />)
    await screen.findByRole('heading', { level: 1 })

    fireEvent.click(bouton('Ajouter une part avec riz'))
    fireEvent.click(bouton('Ajouter une part sans riz'))

    expect(bouton('Ajouter une part avec riz').hasAttribute('disabled')).toBe(true)
    expect(bouton('Ajouter une part sans riz').hasAttribute('disabled')).toBe(true)
  })
})
