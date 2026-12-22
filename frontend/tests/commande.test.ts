import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleEnvoi, preparerDemande, telephoneLu, verifierCoordonnees } from '../src/commande.ts'

describe('Le téléphone (R13)', () => {
  it('accepte 8 chiffres qui commencent par 87, 88 ou 89', () => {
    expect(telephoneLu('87000000')).toBe('87000000')
    expect(telephoneLu('88123456')).toBe('88123456')
    expect(telephoneLu('89654321')).toBe('89654321')
  })

  it('accepte les espaces, les points, les tirets et l’indicatif, comme le serveur', () => {
    expect(telephoneLu(' 87 12 34 56 ')).toBe('87123456')
    expect(telephoneLu('87.12.34.56')).toBe('87123456')
    expect(telephoneLu('87-12-34-56')).toBe('87123456')
    expect(telephoneLu('+689 87 12 34 56')).toBe('87123456')
    expect(telephoneLu('00689 87123456')).toBe('87123456')
  })

  it('refuse les autres numéros', () => {
    expect(telephoneLu('')).toBeNull()
    expect(telephoneLu('40123456')).toBeNull()
    expect(telephoneLu('8712345')).toBeNull()
    expect(telephoneLu('871234567')).toBeNull()
    expect(telephoneLu('87 12 34 5a')).toBeNull()
  })
})

describe('Les coordonnées', () => {
  it('ne signale rien quand le nom et le téléphone sont bons', () => {
    expect(verifierCoordonnees({ nom: 'Client Exemple', telephone: '87000000' })).toEqual({})
  })

  it('demande un nom, même s’il n’y a que des espaces', () => {
    expect(verifierCoordonnees({ nom: '  ', telephone: '87000000' })).toEqual({
      nom: 'Indiquez votre nom.',
    })
  })

  it('refuse un nom de plus de 100 caractères, comme le serveur', () => {
    expect(verifierCoordonnees({ nom: ' ' + 'a'.repeat(100) + ' ', telephone: '87000000' })).toEqual({})
    expect(verifierCoordonnees({ nom: 'a'.repeat(101), telephone: '87000000' })).toEqual({
      nom: 'Le nom est trop long.',
    })
  })

  it('R13 : explique le format du téléphone', () => {
    expect(verifierCoordonnees({ nom: 'Client Exemple', telephone: '40123456' })).toEqual({
      telephone: 'Indiquez un numéro à 8 chiffres qui commence par 87, 88 ou 89.',
    })
  })
})

describe('La demande envoyée au serveur', () => {
  const coordonnees = { nom: ' Client Exemple ', telephone: '87 00 00 00' }

  it('R06 : garde seulement les formules choisies, sans prix (R09)', () => {
    const demande = preparerDemande({ 1: 2, 2: 0, 3: 1 }, 'maroe', '', coordonnees)

    expect(demande).toEqual({
      nomClient: 'Client Exemple',
      telephone: '87000000',
      remise: 'maroe',
      lieuDepose: null,
      lignes: [
        { formuleId: 1, quantite: 2 },
        { formuleId: 3, quantite: 1 },
      ],
    })
  })

  it('R11 : envoie l’endroit où déposer pour une livraison', () => {
    const demande = preparerDemande({ 1: 1 }, 'fare', '  Devant le magasin ', coordonnees)

    expect(demande.remise).toBe('fare')
    expect(demande.lieuDepose).toBe('Devant le magasin')
  })

  it('R13 : n’envoie pas d’endroit pour un retrait à Maroe', () => {
    expect(preparerDemande({ 1: 1 }, 'maroe', 'Devant le magasin', coordonnees).lieuDepose).toBeNull()
  })
})

describe('La clé d’envoi (R17)', () => {
  let numero = 0
  const nouvelle = () => `cle-${++numero}`

  it('garde la même clé quand la même commande est renvoyée', () => {
    const premiere = cleEnvoi(null, 'commande A', nouvelle)
    const seconde = cleEnvoi(premiere, 'commande A', nouvelle)

    expect(seconde.cle).toBe(premiere.cle)
  })

  it('change de clé quand la commande a changé', () => {
    const premiere = cleEnvoi(null, 'commande A', nouvelle)
    const seconde = cleEnvoi(premiere, 'commande B', nouvelle)

    expect(seconde.cle).not.toBe(premiere.cle)
    expect(seconde.contenu).toBe('commande B')
  })

  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('crée par défaut une clé au format UUID, que le serveur exige', () => {
    expect(cleEnvoi(null, 'commande A').cle).toMatch(UUID)
  })

  it('crée aussi une clé UUID hors https, où randomUUID n’existe pas', () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })

    const { cle } = cleEnvoi(null, 'commande A')

    expect(cle).toMatch(UUID)
    expect(cleEnvoi(null, 'commande A').cle).not.toBe(cle)
  })
})
