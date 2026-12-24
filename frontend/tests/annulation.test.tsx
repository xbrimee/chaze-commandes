import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PageCommande } from '../src/PageCommande.tsx'

const JETON = '9b2e6f1c-7d4a-4e8b-a3c5-1f0d2e3b4c5a'

const COMMANDE = {
  jeton: JETON,
  etat: 'enregistree',
  remise: 'maroe',
  lignes: [{ formuleId: 1, nom: 'avec riz', quantite: 2, prixUnitaireXpf: 1000 }],
  fraisLivraisonXpf: 0,
  totalXpf: 2000,
  annulable: true,
  vente: { plat: 'Porc au caramel', dateVente: '2027-01-08', dateLimite: '2027-01-07T06:00:00.000Z' },
}
const ANNULEE = { ...COMMANDE, etat: 'annulee', annulable: false }

const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })

const bouton = (name: string) => screen.getByRole('button', { name })

/** Ouvre le lien de COMMANDE. Les réponses suivantes sont pour l'annulation et ce qui la suit. */
async function ouvrir(...suivantes: (Response | Error | Promise<Response>)[]) {
  const appels = vi.fn<typeof fetch>().mockResolvedValueOnce(json(COMMANDE))
  for (const reponse of suivantes) {
    if (reponse instanceof Error) appels.mockRejectedValueOnce(reponse)
    else appels.mockReturnValueOnce(Promise.resolve(reponse))
  }
  vi.stubGlobal('fetch', appels)
  render(<PageCommande jeton={JETON} />)
  await screen.findByRole('button', { name: 'Annuler ma commande' })
  return appels
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Annuler sa commande', () => {
  it('R19 : dit jusqu’à quand annuler, et demande une confirmation avant d’envoyer', async () => {
    const appels = await ouvrir()
    expect(screen.getByText(/^Possible jusqu’au mercredi 6 janvier, 20\sh\.$/)).toBeTruthy()

    fireEvent.click(bouton('Annuler ma commande'))

    const question = screen.getByText('Annuler cette commande ? Vos parts seront rendues.')
    expect(document.activeElement).toBe(question)
    expect(appels).toHaveBeenCalledTimes(1)
  })

  it('donne le focus à la question même si le bouton est touché dès son apparition', async () => {
    const guet = new MutationObserver(() => {
      if (!screen.queryByText(/^Possible/)) return
      guet.disconnect()
      fireEvent.click(bouton('Annuler ma commande'))
    })
    guet.observe(document.body, { childList: true, subtree: true })
    vi.stubGlobal('fetch', async () => json(COMMANDE))
    render(<PageCommande jeton={JETON} />)

    const question = await screen.findByText(/^Annuler cette commande/)
    expect(document.activeElement).toBe(question)
  })

  it('garde la commande après « Non, la garder », et rend le focus au bouton', async () => {
    const appels = await ouvrir()

    fireEvent.click(bouton('Annuler ma commande'))
    fireEvent.click(bouton('Non, la garder'))

    expect(document.activeElement).toBe(bouton('Annuler ma commande'))
    expect(appels).toHaveBeenCalledTimes(1)
  })

  it('R12 : annule, et dit que les parts sont rendues et qu’il n’y a rien à payer', async () => {
    const appels = await ouvrir(json(ANNULEE))

    fireEvent.click(bouton('Annuler ma commande'))
    fireEvent.click(bouton('Oui, annuler'))

    const phrase = 'Commande annulée : vos parts sont rendues, vous n’avez rien à payer.'
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(phrase))
    expect(appels.mock.calls[1]![0]).toBe(`/api/commandes/${JETON}/annulation`)
    expect(screen.queryByText(/^À payer/)).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })))
  })

  it('n’envoie qu’une annulation, et ne propose plus de garder la commande dès l’envoi', async () => {
    const appels = await ouvrir(new Promise<Response>(() => {}))

    fireEvent.click(bouton('Annuler ma commande'))
    fireEvent.click(bouton('Oui, annuler'))
    fireEvent.click(bouton('Annulation…'))

    expect(screen.getAllByRole('button')).toEqual([bouton('Annulation…')])
    expect(bouton('Annulation…').getAttribute('aria-disabled')).toBe('true')
    expect(appels).toHaveBeenCalledTimes(2)
  })

  it('R12 : après une coupure, propose seulement de réessayer, puis annule', async () => {
    const appels = await ouvrir(new TypeError('Failed to fetch'), json(ANNULEE))
    fireEvent.click(bouton('Annuler ma commande'))
    fireEvent.click(bouton('Oui, annuler'))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'L’annulation n’est peut-être pas passée. Vérifiez votre connexion, puis réessayez.',
    )
    // La commande est peut-être déjà annulée : la page ne propose plus de la garder.
    expect(screen.getAllByRole('button')).toEqual([bouton('Réessayer')])
    fireEvent.click(bouton('Réessayer'))
    expect(screen.getAllByRole('button')).toEqual([bouton('Annulation…')])
    expect(screen.queryByRole('alert')).toBeNull()

    expect(await screen.findByText(/^Commande annulée/)).toBeTruthy()
    expect(appels).toHaveBeenCalledTimes(3)
  })

  it('R19 : montre le refus, le numéro de Chaze et l’état relu de la commande', async () => {
    const message = 'Cette commande est déjà prête : elle ne peut plus être annulée.'
    await ouvrir(
      json({ code: 'ANNULATION_IMPOSSIBLE', message }, 409),
      json({ ...COMMANDE, etat: 'prete', annulable: false }),
    )
    fireEvent.click(bouton('Annuler ma commande'))
    fireEvent.click(bouton('Oui, annuler'))

    expect(await screen.findByText('Votre commande est prête.')).toBeTruthy()
    const refus = screen.getByText(message)
    await waitFor(() => expect(document.activeElement).toBe(refus))
    expect(screen.getByRole('link', { name: /^89\s21\s49\s08$/ })).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('R19 : sans bouton quand l’annulation n’est plus possible', async () => {
    vi.stubGlobal('fetch', async () => json({ ...COMMANDE, annulable: false }))
    render(<PageCommande jeton={JETON} />)

    expect(await screen.findByText('Votre commande est enregistrée.')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
