import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PageGestion } from '../src/PageGestion.tsx'

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })
const FERMEE = () => json({ code: 'CONNEXION_REQUISE', message: 'Connectez-vous pour continuer.' }, 401)
const OUVERTE = () => json({ connecte: true })
const COUPURE = new TypeError('Failed to fetch')

const bouton = (name: string) => screen.getByRole('button', { name })
const champ = () => screen.getByLabelText<HTMLInputElement>('Mot de passe')

const VENTE_OUVERTE = {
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
const ventes = vi.fn<typeof fetch>(async () => json([]))

/** Ouvre /gestion, sans aucune vente. La première réponse dit si l'appareil est connecté. */
async function ouvrir(...reponses: (Response | Error | Promise<Response>)[]) {
  const appels = vi.fn<typeof fetch>()
  for (const reponse of reponses) {
    if (reponse instanceof Error) appels.mockRejectedValueOnce(reponse)
    else appels.mockReturnValueOnce(Promise.resolve(reponse))
  }
  vi.stubGlobal('fetch', (...appel: Parameters<typeof fetch>) =>
    (String(appel[0]).startsWith('/api/gestion/ventes') ? ventes : appels)(...appel),
  )
  render(<PageGestion />)
  await screen.findByRole('heading', { level: 1 })
  return appels
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('La page /gestion', () => {
  it('R14 : demande le mot de passe, puis ouvre l’espace', async () => {
    const appels = await ouvrir(FERMEE(), OUVERTE())
    expect(screen.queryByRole('button', { name: 'Se déconnecter' })).toBeNull()

    fireEvent.change(champ(), { target: { value: 'k7mp-x4qd-9wtr-h2nb' } })
    fireEvent.click(bouton('Se connecter'))

    expect(await screen.findByRole('button', { name: 'Se déconnecter' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
    expect(appels.mock.calls.map(([adresse]) => adresse)).toEqual([
      '/api/gestion/session',
      '/api/gestion/connexion',
    ])
  })

  it('R14 : ramène à la connexion si la session expire avant la lecture des ventes', async () => {
    ventes.mockResolvedValueOnce(FERMEE())
    await ouvrir(OUVERTE())

    expect(await screen.findByLabelText('Mot de passe')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
  })

  it('propose de réessayer si la page n’a pas pu se charger', async () => {
    await ouvrir(COUPURE, FERMEE())

    fireEvent.click(bouton('Réessayer'))

    expect(await screen.findByLabelText('Mot de passe')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Gestion' }))
  })

  it.each([
    ['ferme la session', json({ connecte: false })],
    ['ramène à la connexion si la session a déjà expiré', FERMEE()],
  ])('R14 : « Se déconnecter » %s', async (_cas, reponse) => {
    const appels = await ouvrir(OUVERTE(), reponse)

    fireEvent.click(bouton('Se déconnecter'))

    await waitFor(() => expect(champ().value).toBe(''))
    expect(appels.mock.calls[1]![0]).toBe('/api/gestion/deconnexion')
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
  })

  it.each([
    ['réussit', json({ connecte: false })],
    ['se perd', COUPURE],
  ])('R14 : la session expire pendant une déconnexion qui %s, la connexion attend sa réponse', async (_cas, reponse) => {
    let lire = (_reponse: Response) => {}
    let repondre = (_reponse: Response | Promise<never>) => {}
    ventes.mockReturnValueOnce(new Promise((resoudre) => (lire = resoudre)))
    await ouvrir(OUVERTE(), new Promise<Response>((resoudre) => (repondre = resoudre)))
    fireEvent.click(bouton('Se déconnecter'))

    await act(async () => lire(FERMEE()))
    expect(screen.queryByLabelText('Mot de passe')).toBeNull()

    repondre(reponse instanceof Error ? Promise.reject(reponse) : reponse)
    expect(await screen.findByLabelText('Mot de passe')).toBeTruthy()
  })

  it('R14 : une action restée sans réponse ne referme pas la session ouverte depuis', async () => {
    let repondre = (_reponse: Response) => {}
    ventes
      .mockResolvedValueOnce(json([VENTE_OUVERTE]))
      .mockReturnValueOnce(new Promise((resoudre) => (repondre = resoudre)))
    await ouvrir(OUVERTE(), json({ connecte: false }), OUVERTE())
    fireEvent.click(await screen.findByRole('button', { name: 'Fermer' }))
    fireEvent.click(bouton('Oui, fermer'))
    const fermeture = ['/api/gestion/ventes/1/fermeture', expect.objectContaining({ method: 'POST' })]
    expect(ventes).toHaveBeenLastCalledWith(...fermeture)
    fireEvent.click(bouton('Se déconnecter'))
    fireEvent.change(await screen.findByLabelText('Mot de passe'), { target: { value: 'k7mp-x4qd-9wtr-h2nb' } })
    fireEvent.click(bouton('Se connecter'))
    await screen.findByRole('button', { name: 'Se déconnecter' })

    await act(async () => repondre(FERMEE()))

    expect(bouton('Se déconnecter')).toBeTruthy()
  })

  it('R14 : dit que la déconnexion n’est peut-être pas passée après une coupure', async () => {
    await ouvrir(OUVERTE(), COUPURE)

    fireEvent.click(bouton('Se déconnecter'))

    expect((await screen.findByRole('alert')).textContent).toMatch(/^La déconnexion n’est peut-être pas passée/)
    expect(bouton('Se déconnecter')).toBeTruthy()
  })

  it('demande aux moteurs de recherche de l’ignorer', async () => {
    await ouvrir(FERMEE())

    expect(document.head.querySelector('meta[name=robots]')?.getAttribute('content')).toBe('noindex')
  })
})
