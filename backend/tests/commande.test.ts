import { describe, expect, it } from 'vitest'
import { calculerCommande } from '../src/services/commande.ts'

const AVEC_RIZ = { id: 3, nom: 'avec riz', prixXpf: 1000 }
const SANS_RIZ = { id: 4, nom: 'sans riz', prixXpf: 1300 }
const formules = [AVEC_RIZ, SANS_RIZ]
const LIVRAISON = { fraisXpf: 100, offerteDes: 3 }

describe("Le total d'une commande", () => {
  it('R09 : 2 parts à 1 000 F et 1 part à 1 300 F donnent 3 300 F', () => {
    const commande = calculerCommande(
      [
        { formuleId: AVEC_RIZ.id, quantite: 2 },
        { formuleId: SANS_RIZ.id, quantite: 1 },
      ],
      formules,
      null,
    )

    expect(commande).toEqual({
      lignes: [
        { formuleId: 3, quantite: 2, prixUnitaireXpf: 1000 },
        { formuleId: 4, quantite: 1, prixUnitaireXpf: 1300 },
      ],
      fraisLivraisonXpf: 0,
      totalXpf: 3300,
    })
  })

  it('R09 : un prix envoyé par le navigateur est ignoré', () => {
    const ligneTruquee = { formuleId: AVEC_RIZ.id, quantite: 1, prixXpf: 1, prixUnitaireXpf: 1 }

    expect(calculerCommande([ligneTruquee], formules, null)).toEqual({
      lignes: [{ formuleId: 3, quantite: 1, prixUnitaireXpf: 1000 }],
      fraisLivraisonXpf: 0,
      totalXpf: 1000,
    })
  })

  it("R09 : une formule d'une autre vente est refusée", () => {
    const demande = [
      { formuleId: AVEC_RIZ.id, quantite: 1 },
      { formuleId: 1, quantite: 1 },
    ]

    expect(() => calculerCommande(demande, formules, null)).toThrow(
      expect.objectContaining({ code: 'FORMULE_INCONNUE' }),
    )
  })

  it('R06 : une commande sans part est refusée', () => {
    expect(() => calculerCommande([], formules, null)).toThrow(
      expect.objectContaining({ code: 'COMMANDE_VIDE' }),
    )
  })

  it.each([0, -1, 1.5, Number.NaN, 1001, Number.MAX_VALUE])('R06 : une quantité de %s est refusée', (quantite) => {
    const demande = [
      { formuleId: AVEC_RIZ.id, quantite: 2 },
      { formuleId: SANS_RIZ.id, quantite },
    ]

    expect(() => calculerCommande(demande, formules, null)).toThrow(
      expect.objectContaining({ code: 'QUANTITE_INVALIDE' }),
    )
  })

  it('R10 : le total reste exact à la quantité maximale', () => {
    const demande = [{ formuleId: AVEC_RIZ.id, quantite: 1000 }]

    expect(calculerCommande(demande, formules, null).totalXpf).toBe(1_000_000)
  })

  it('R06 : la même formule envoyée deux fois est refusée', () => {
    const ligne = { formuleId: AVEC_RIZ.id, quantite: 1 }

    expect(() => calculerCommande([ligne, ligne], formules, null)).toThrow(
      expect.objectContaining({ code: 'FORMULE_EN_DOUBLE' }),
    )
  })
})

describe('Les frais de livraison', () => {
  it('R11 : 2 parts avec riz livrées donnent 2 000 + 100 = 2 100 F', () => {
    const commande = calculerCommande([{ formuleId: AVEC_RIZ.id, quantite: 2 }], formules, LIVRAISON)

    expect(commande).toMatchObject({ fraisLivraisonXpf: 100, totalXpf: 2100 })
  })

  it('R11 : la livraison est offerte dès 3 parts, toutes formules confondues', () => {
    const demande = [
      { formuleId: AVEC_RIZ.id, quantite: 2 },
      { formuleId: SANS_RIZ.id, quantite: 1 },
    ]

    expect(calculerCommande(demande, formules, LIVRAISON)).toMatchObject({
      fraisLivraisonXpf: 0,
      totalXpf: 3300,
    })
  })

  it('R11 : un retrait à Maroe ne paie pas de frais', () => {
    const demande = [{ formuleId: AVEC_RIZ.id, quantite: 2 }]

    expect(calculerCommande(demande, formules, null)).toMatchObject({
      fraisLivraisonXpf: 0,
      totalXpf: 2000,
    })
  })

  it("R11 : sans nombre de parts, la livraison n'est jamais offerte", () => {
    const demande = [{ formuleId: AVEC_RIZ.id, quantite: 20 }]
    const jamaisOfferte = { fraisXpf: 100, offerteDes: null }

    expect(calculerCommande(demande, formules, jamaisOfferte)).toMatchObject({
      fraisLivraisonXpf: 100,
      totalXpf: 20_100,
    })
  })
})
