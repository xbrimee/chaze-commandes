import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
  // La confirmation remplace l'adresse par celle du lien.
  history.replaceState(null, '', '/')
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
    expect(appels.mock.calls[0]![0]).toBe('/api/vente')
    expect(screen.getByText('Vendredi 8 janvier')).toBeDefined()
    // Sans puces, VoiceOver dans Safari ne lit plus la liste comme une liste.
    expect(screen.getByRole('list').getAttribute('role')).toBe('list')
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

  it.each([
    ['fermées', { commandesOuvertes: false }],
    ['complètes', { partsRestantes: 0, commandesOuvertes: false }],
  ])('R04 : commandes %s, rappelle le jour aux clients et donne le numéro de Chaze', async (_cas, etat) => {
    repondre(json({ ...VENTE, ...etat }))

    render(<PageVente />)

    expect(
      await screen.findByText('Déjà commandé ? Vente du vendredi 8 janvier : votre lien donne l’état de votre commande.'),
    ).toBeTruthy()
    const numero = screen.getByRole('link', { name: /^89\s21\s49\s08$/ })
    expect(numero.getAttribute('href')).toBe('tel:+68989214908')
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

describe('Retrait ou livraison', () => {
  const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
  const option = (nom: string | RegExp) => screen.getByRole('radio', { name: nom })

  /** Ouvre la vente, choisit des parts, puis passe à l’étape suivante. */
  async function commander(avecRiz: number, sansRiz = 0) {
    repondre(json(VENTE))
    render(<PageVente />)
    await screen.findByRole('heading', { level: 1 })
    for (let i = 0; i < avecRiz; i++) fireEvent.click(bouton('Ajouter une part avec riz'))
    for (let i = 0; i < sansRiz; i++) fireEvent.click(bouton('Ajouter une part sans riz'))
    fireEvent.click(bouton(/^Commander/))
  }

  it('R11 : après « Commander », propose le retrait à Maroe ou la livraison vers Fare ou Parea', async () => {
    await commander(2)

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Où la récupérer ?')
    expect(screen.getAllByRole('radio')).toHaveLength(3)
    expect((option(/Maroe/) as HTMLInputElement).checked).toBe(true)
    expect(option(/Fare/)).toBeTruthy()
    expect(option(/Parea/)).toBeTruthy()
  })

  it('R11 : le retrait à Maroe est gratuit', async () => {
    await commander(2)

    expect(bouton(/^Continuer/).textContent).toMatch(/2\s000\sF/)
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('R11 : la livraison ajoute ses frais au total', async () => {
    await commander(2)

    fireEvent.click(option(/Fare/))

    expect(bouton(/^Continuer/).textContent).toMatch(/2\s100\sF/)
    expect(screen.getByText(/Dont 100\sF de livraison/)).toBeTruthy()
  })

  it('R11 : la livraison est offerte dès 3 parts, toutes formules confondues', async () => {
    await commander(2, 1)

    fireEvent.click(option(/Parea/))

    expect(bouton(/^Continuer/).textContent).toMatch(/3\s300\sF/)
    expect(screen.getByText('Livraison offerte.')).toBeTruthy()
  })

  it('R13 : pour une livraison, demande où déposer la commande', async () => {
    await commander(1)

    fireEvent.click(option(/Fare/))

    expect(screen.getByRole('textbox', { name: 'Où la déposer ?' })).toBeTruthy()
  })

  it('R11 : refuse de continuer une livraison sans endroit où déposer', async () => {
    await commander(1)
    fireEvent.click(option(/Fare/))

    fireEvent.click(bouton(/^Continuer/))

    const champ = screen.getByRole('textbox', { name: 'Où la déposer ?' })
    expect(screen.getByRole('alert').textContent).toBe('Précisez où déposer votre commande.')
    expect(champ.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(champ)
  })

  it('R11 : le message disparaît dès que l’endroit est écrit', async () => {
    await commander(1)
    fireEvent.click(option(/Fare/))
    fireEvent.click(bouton(/^Continuer/))

    fireEvent.change(screen.getByRole('textbox', { name: 'Où la déposer ?' }), {
      target: { value: 'Devant le magasin' },
    })

    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('rappelle les parts choisies, et y revient sans les perdre', async () => {
    await commander(2, 1)

    fireEvent.click(bouton(/2 avec riz, 1 sans riz/))

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(VENTE.plat)
    expect(screen.getByRole('status', { name: 'Parts avec riz' }).textContent).toBe('2')
    expect(screen.getByRole('status', { name: 'Parts sans riz' }).textContent).toBe('1')
  })

  it('garde le choix de livraison et l’endroit en revenant aux parts', async () => {
    await commander(1)
    fireEvent.click(option(/Parea/))
    fireEvent.change(screen.getByRole('textbox', { name: 'Où la déposer ?' }), {
      target: { value: 'Devant la mairie' },
    })

    fireEvent.click(bouton(/1 avec riz/))
    fireEvent.click(bouton(/^Commander/))

    expect((option(/Parea/) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('Devant la mairie')
  })

  it('R11 : recalcule le total quand on revient changer les parts', async () => {
    await commander(2)
    fireEvent.click(option(/Fare/))

    fireEvent.click(bouton(/2 avec riz/))
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
    fireEvent.click(bouton('Ajouter une part avec riz'))
    fireEvent.click(bouton(/^Commander/))

    expect(bouton(/^Continuer/).textContent).toMatch(/3\s000\sF/)
    expect(screen.getByText('Livraison offerte.')).toBeTruthy()
    expect((option(/Fare/) as HTMLInputElement).checked).toBe(true)
  })

  it('met le titre de l’étape en avant pour les lecteurs d’écran', async () => {
    await commander(1)

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
  })
})

describe('Vos coordonnées', () => {
  const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
  const champ = (nom: string) => screen.getByRole('textbox', { name: nom }) as HTMLInputElement
  const ecrire = (nom: string, valeur: string) => fireEvent.change(champ(nom), { target: { value: valeur } })
  const ENREGISTREE = {
    jeton: '9b2e6f1c-7d4a-4e8b-a3c5-1f0d2e3b4c5a',
    lignes: [{ formuleId: 1, quantite: 2, prixUnitaireXpf: 1000 }],
    fraisLivraisonXpf: 100,
    totalXpf: 2100,
  }

  /** 2 avec riz livrées vers Fare, jusqu’à l’écran des coordonnées. Les réponses suivent celle de la vente. */
  async function jusquAuxCoordonnees(...envois: (Response | Error)[]) {
    const appels = repondre(json(VENTE), ...envois)
    render(<PageVente />)
    await screen.findByRole('heading', { level: 1 })
    fireEvent.click(bouton('Ajouter une part avec riz'))
    fireEvent.click(bouton('Ajouter une part avec riz'))
    fireEvent.click(bouton(/^Commander/))
    fireEvent.click(screen.getByRole('radio', { name: /Fare/ }))
    ecrire('Où la déposer ?', 'Devant le magasin')
    fireEvent.click(bouton(/^Continuer/))
    return appels
  }

  const remplir = () => {
    ecrire('Nom', 'Client Exemple')
    ecrire('Téléphone', '87 00 00 00')
  }

  /** Le corps envoyé par le n-ième appel à fetch, la vente étant le premier. */
  const corps = (appels: ReturnType<typeof repondre>, n: number) =>
    JSON.parse(appels.mock.calls[n]![1]!.body as string) as Record<string, unknown>

  it('R13 : demande seulement le nom et le téléphone', async () => {
    await jusquAuxCoordonnees()

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Vos coordonnées')
    expect(screen.getAllByRole('textbox')).toHaveLength(2)
    expect(champ('Téléphone').type).toBe('tel')
    expect(bouton(/^Commander/).textContent).toMatch(/2\s100\sF/)
  })

  it('R13 : refuse d’envoyer sans nom ni bon téléphone, et dit quoi corriger', async () => {
    const appels = await jusquAuxCoordonnees()
    ecrire('Téléphone', '40123456')

    fireEvent.click(bouton(/^Commander/))

    expect(screen.getByText('Indiquez votre nom.')).toBeTruthy()
    expect(screen.getByText('Indiquez un numéro à 8 chiffres qui commence par 87, 88 ou 89.')).toBeTruthy()
    expect(champ('Nom').getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(champ('Nom'))
    expect(appels).toHaveBeenCalledTimes(1)
  })

  it('R09 : envoie la commande sans prix, avec sa clé d’envoi (R17)', async () => {
    const appels = await jusquAuxCoordonnees(json(ENREGISTREE, 201))
    remplir()

    fireEvent.click(bouton(/^Commander/))

    await screen.findByRole('heading', { level: 1, name: 'Merci, Client.' })
    expect(appels.mock.calls[1]![0]).toBe('/api/commandes')
    const { cleEnvoi, ...demande } = corps(appels, 1)
    expect(cleEnvoi).toMatch(/^[0-9a-f-]{36}$/)
    expect(demande).toEqual({
      nomClient: 'Client Exemple',
      telephone: '87000000',
      remise: 'fare',
      lieuDepose: 'Devant le magasin',
      lignes: [{ formuleId: 1, quantite: 2 }],
    })
  })

  it('confirme la commande avec le total calculé par le serveur', async () => {
    await jusquAuxCoordonnees(json({ ...ENREGISTREE, totalXpf: 2200 }, 201))
    remplir()

    fireEvent.click(bouton(/^Commander/))

    expect(await screen.findByText('On vous dépose votre commande vendredi 8 janvier.')).toBeTruthy()
    expect(screen.getByText('2 avec riz')).toBeTruthy()
    expect(screen.getByRole('list').getAttribute('role')).toBe('list')
    expect(screen.getByText('Livraison vers Fare : Devant le magasin')).toBeTruthy()
    expect(screen.getByText('À payer à la livraison')).toBeTruthy()
    expect(screen.getByText(/2\s200\sF/)).toBeTruthy()
    // React pose le focus juste après l'affichage.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })))
  })

  it('donne le lien de la commande (D13), et l’adresse devient ce lien', async () => {
    await jusquAuxCoordonnees(json(ENREGISTREE, 201))
    remplir()

    fireEvent.click(bouton(/^Commander/))

    const lien = await screen.findByRole('link', { name: /\/commande\/9b2e6f1c-/ })
    expect(lien.getAttribute('href')).toBe('/commande/9b2e6f1c-7d4a-4e8b-a3c5-1f0d2e3b4c5a')
    // Recharger la page montre la commande, et non un formulaire vide à renvoyer.
    expect(location.pathname).toBe('/commande/9b2e6f1c-7d4a-4e8b-a3c5-1f0d2e3b4c5a')
  })

  it('montre sur cet écran un refus qui porte sur les coordonnées, et garde le formulaire', async () => {
    await jusquAuxCoordonnees(json({ code: 'DEMANDE_INVALIDE', message: 'Le numéro n’est pas valide.' }, 400))
    remplir()

    fireEvent.click(bouton(/^Commander/))

    expect((await screen.findByRole('alert')).textContent).toBe('Le numéro n’est pas valide.')
    expect(champ('Nom').value).toBe('Client Exemple')
    // Rien n'a été enregistré : la commande reste modifiable.
    expect(champ('Nom').readOnly).toBe(false)
    expect(bouton(/^Modifier le retrait/).hasAttribute('disabled')).toBe(false)
  })

  it('R07 : sans assez de parts, ramène aux parts avec le message et le stock à jour', async () => {
    const appels = await jusquAuxCoordonnees(
      json({ code: 'PARTS_INSUFFISANTES', message: 'Il ne reste qu’une part.' }, 409),
      json({ ...VENTE, partsRestantes: 1 }),
    )
    remplir()

    fireEvent.click(bouton(/^Commander/))

    expect(await screen.findByRole('heading', { level: 1, name: 'Porc au caramel' })).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe('Il ne reste qu’une part.')
    // Le nouveau stock est annoncé.
    expect((await screen.findByText(/^1\spart restante$/)).getAttribute('role')).toBe('status')
    expect(appels.mock.lastCall![0]).toBe('/api/vente')
    // Ses parts sont gardées, mais il ne peut pas continuer avec trop de parts.
    expect(screen.getByRole('status', { name: 'Parts avec riz' }).textContent).toBe('2')
    fireEvent.click(bouton(/^Commander/))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Porc au caramel')
    expect(screen.getByRole('alert').textContent).toMatch(/^1\spart restante : retirez des parts/)

    fireEvent.click(bouton('Retirer une part avec riz'))
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(bouton(/^Commander/))
    fireEvent.click(bouton(/^Continuer/))
    expect(champ('Nom').value).toBe('Client Exemple')
  })

  it('R04 : des commandes fermées pendant la saisie ramènent à la vente, qui le dit', async () => {
    await jusquAuxCoordonnees(
      json({ code: 'COMMANDES_FERMEES', message: 'Les commandes sont fermées.' }, 409),
      json({ ...VENTE, commandesOuvertes: false }),
    )
    remplir()

    fireEvent.click(bouton(/^Commander/))

    expect(await screen.findByText(/^Les commandes sont fermées depuis/)).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Porc au caramel')
    expect(screen.queryByRole('button', { name: /^Commander/ })).toBeNull()
  })

  it('R07 : une vente remplacée garde l’écran et son message, sans les parts des formules disparues', async () => {
    await jusquAuxCoordonnees(
      json({ code: 'FORMULE_INCONNUE', message: 'Cette formule n’est pas proposée à cette vente.' }, 409),
      json({ ...VENTE, dateVente: '2027-01-15', formules: [{ id: 3, nom: 'avec riz', prixXpf: 1100 }] }),
    )
    remplir()

    fireEvent.click(bouton(/^Commander/))

    expect(await screen.findByText(/1\s100\sF/)).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe('Cette formule n’est pas proposée à cette vente.')
    const titre = screen.getByRole('heading', { level: 1, name: 'Porc au caramel' })
    await waitFor(() => expect(document.activeElement).toBe(titre))
    expect(screen.getByRole('status', { name: 'Parts avec riz' }).textContent).toBe('0')
    fireEvent.click(bouton(/^Commander/))
    expect(screen.getByRole('alert').textContent).toBe('Choisissez au moins une part.')
  })

  it('garde l’écran et le message du refus quand la relecture ne trouve plus de vente', async () => {
    const appels = await jusquAuxCoordonnees(
      json({ code: 'AUCUNE_VENTE', message: 'Aucune vente n’est ouverte pour le moment.' }, 409),
      json({ code: 'AUCUNE_VENTE', message: 'Aucune vente.' }, 404),
    )
    remplir()

    fireEvent.click(bouton(/^Commander/))

    await waitFor(() => expect(appels).toHaveBeenCalledTimes(3))
    await act(async () => {})
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Porc au caramel')
    expect(screen.getByRole('alert').textContent).toBe('Aucune vente n’est ouverte pour le moment.')
  })

  it('R04 : une relecture plus ancienne ne remplace pas la plus récente', async () => {
    let ancienne: (reponse: Response) => void = () => {}
    const refus = { code: 'PARTS_INSUFFISANTES', message: 'Il ne reste que 12 parts.' }
    const appels = await jusquAuxCoordonnees(
      json(refus, 409),
      new Promise<Response>((arrivee) => (ancienne = arrivee)) as unknown as Response,
      json(refus, 409),
      json({ ...VENTE, partsRestantes: 0, commandesOuvertes: false }),
    )
    remplir()
    fireEvent.click(bouton(/^Commander/))
    await screen.findByRole('heading', { level: 1, name: 'Porc au caramel' })

    // La première relecture tarde : le client renvoie sa commande, refusée à nouveau.
    fireEvent.click(bouton(/^Commander/))
    fireEvent.click(bouton(/^Continuer/))
    fireEvent.click(bouton(/^Commander/))
    expect(await screen.findByText('Toutes les parts sont prises.')).toBeTruthy()
    await act(async () => ancienne(json(VENTE)))

    expect(appels).toHaveBeenCalledTimes(5)
    expect(screen.getByText('Toutes les parts sont prises.')).toBeTruthy()
  })

  /** Une relecture de la vente qui n’arrive qu’au moment voulu par le test. */
  function relectureEnAttente() {
    let arriver: (reponse: Response) => void = () => {}
    const reponse = new Promise<Response>((resolue) => (arriver = resolue)) as unknown as Response
    return { reponse, arriver: (vente: Vente) => act(async () => arriver(json(vente))) }
  }
  // Une fonction : le corps d’une réponse ne se lit qu’une fois.
  const partsRefusees = () => json({ code: 'PARTS_INSUFFISANTES', message: 'Il ne reste que 12 parts.' }, 409)
  const AUTRE_VENTE = { ...VENTE, dateVente: '2027-01-15', formules: [{ id: 3, nom: 'avec riz', prixXpf: 1100 }] }

  it('R17 : après un envoi incertain, renvoie la même demande même si la vente a été relue', async () => {
    const relecture = relectureEnAttente()
    const appels = await jusquAuxCoordonnees(partsRefusees(), relecture.reponse, new TypeError('Failed to fetch'))
    remplir()
    fireEvent.click(bouton(/^Commander/))
    await screen.findByRole('heading', { level: 1, name: 'Porc au caramel' })
    fireEvent.click(bouton(/^Commander/))
    fireEvent.click(bouton(/^Continuer/))
    fireEvent.click(bouton(/^Commander/))
    await screen.findByRole('button', { name: /^Renvoyer la commande/ })

    await relecture.arriver(AUTRE_VENTE)
    fireEvent.click(bouton(/^Renvoyer la commande/))

    await waitFor(() => expect(appels).toHaveBeenCalledTimes(5))
    expect(corps(appels, 4)).toEqual(corps(appels, 3))
  })

  it('garde sur la confirmation la vente de la commande, même relue ensuite', async () => {
    const relecture = relectureEnAttente()
    await jusquAuxCoordonnees(partsRefusees(), relecture.reponse, json(ENREGISTREE, 201))
    remplir()
    fireEvent.click(bouton(/^Commander/))
    await screen.findByRole('heading', { level: 1, name: 'Porc au caramel' })
    fireEvent.click(bouton(/^Commander/))
    fireEvent.click(bouton(/^Continuer/))
    fireEvent.click(bouton(/^Commander/))
    await screen.findByText('On vous dépose votre commande vendredi 8 janvier.')

    await relecture.arriver(AUTRE_VENTE)

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Vendredi 8 janvier')
    expect(screen.getByText('2 avec riz')).toBeTruthy()
  })

  it('R07 : une formule retirée puis remise par les relectures repart de zéro', async () => {
    const relecture = relectureEnAttente()
    await jusquAuxCoordonnees(partsRefusees(), relecture.reponse, partsRefusees(), json(VENTE))
    remplir()
    fireEvent.click(bouton(/^Commander/))
    await screen.findByRole('heading', { level: 1, name: 'Porc au caramel' })
    fireEvent.click(bouton(/^Commander/))
    fireEvent.click(bouton(/^Continuer/))

    // La relecture retire la formule pendant que le client est sur ses coordonnées,
    // puis une seconde relecture la remet.
    await relecture.arriver(AUTRE_VENTE)
    fireEvent.click(bouton(/^Commander/))
    expect(await screen.findByText(/1\s000\sF/)).toBeTruthy()

    expect(screen.getByRole('status', { name: 'Parts avec riz' }).textContent).toBe('0')
  })

  it('R17 : sans réseau, propose de renvoyer la même commande avec la même clé', async () => {
    const appels = await jusquAuxCoordonnees(new TypeError('Failed to fetch'), json(ENREGISTREE, 201))
    remplir()

    fireEvent.click(bouton(/^Commander/))
    expect((await screen.findByRole('alert')).textContent).toMatch(/pas partie/)
    fireEvent.click(bouton(/^Renvoyer la commande/))

    await screen.findByText('On vous dépose votre commande vendredi 8 janvier.')
    expect(corps(appels, 2).cleEnvoi).toBe(corps(appels, 1).cleEnvoi)
  })

  it('R17 : après un envoi incertain, fige la commande jusqu’à ce qu’elle soit renvoyée', async () => {
    // Si elle a été enregistrée, une commande modifiée aurait une nouvelle clé : un doublon.
    await jusquAuxCoordonnees(new TypeError('Failed to fetch'))
    remplir()

    fireEvent.click(bouton(/^Commander/))
    await screen.findByRole('alert')

    expect(champ('Nom').readOnly).toBe(true)
    expect(champ('Téléphone').readOnly).toBe(true)
    expect(bouton(/^Modifier le retrait/).hasAttribute('disabled')).toBe(true)
    expect(bouton(/^Renvoyer la commande/)).toBeTruthy()
  })

  it('fige les coordonnées pendant l’envoi', async () => {
    const appels = await jusquAuxCoordonnees()
    appels.mockReturnValueOnce(new Promise(() => {}))
    remplir()

    fireEvent.click(bouton(/^Commander/))

    expect(champ('Nom').readOnly).toBe(true)
    expect(champ('Téléphone').readOnly).toBe(true)
    expect(bouton(/^Modifier le retrait/).hasAttribute('disabled')).toBe(true)
  })

  it('R17 : un double appui pendant l’envoi n’envoie la commande qu’une fois', async () => {
    const appels = await jusquAuxCoordonnees()
    appels.mockReturnValueOnce(new Promise(() => {}))
    remplir()

    fireEvent.click(bouton(/^Commander/))
    fireEvent.click(bouton(/^Envoi/))

    expect(appels).toHaveBeenCalledTimes(2)
    expect(bouton(/^Envoi/).getAttribute('aria-disabled')).toBe('true')
  })

  it('revient au retrait sans perdre la livraison ni l’endroit', async () => {
    await jusquAuxCoordonnees()

    fireEvent.click(bouton('Modifier le retrait : Livraison vers Fare'))

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Où la récupérer ?')
    expect(champ('Où la déposer ?').value).toBe('Devant le magasin')
  })
})
