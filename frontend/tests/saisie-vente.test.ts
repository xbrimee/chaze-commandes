import { describe, expect, it } from 'vitest'
import { preparerVente, saisieDepuis, type Saisie } from '../src/saisie-vente.ts'
import type { VenteDeGestion } from '../src/vente.ts'

const DERNIERE: VenteDeGestion = {
  id: 1,
  plat: 'Porc au caramel',
  dateVente: '2027-01-08',
  dateLimite: '2027-01-07T06:00:00.000Z',
  etat: 'fermee',
  partsTotal: 20,
  partsRestantes: 3,
  limitePassee: true,
  livraison: { fraisXpf: 100, offerteDes: 3 },
  formules: [
    { id: 1, nom: 'avec riz', prixXpf: 1000 },
    { id: 2, nom: 'sans riz', prixXpf: 1300 },
  ],
}

const SAISIE: Saisie = {
  plat: ' Poulet citron ',
  dateVente: '2027-01-15',
  limiteJour: '2027-01-13',
  limiteHeure: '20:00',
  parts: '20',
  frais: '100',
  offerteDes: '3',
  formules: [{ nom: ' avec riz ', prix: '1 000' }],
}

describe('Une nouvelle vente', () => {
  it('reprend les parts, les formules, la livraison et l’heure limite de la dernière', () => {
    expect(saisieDepuis(DERNIERE)).toEqual({
      plat: '',
      dateVente: '',
      limiteJour: '',
      limiteHeure: '20:00',
      parts: '20',
      frais: '100',
      offerteDes: '3',
      formules: [
        { nom: 'avec riz', prix: '1000' },
        { nom: 'sans riz', prix: '1300' },
      ],
    })
  })

  it('R11 : laisse vide une livraison jamais offerte', () => {
    const livraison = { fraisXpf: 100, offerteDes: null }

    expect(saisieDepuis({ ...DERNIERE, livraison }).offerteDes).toBe('')
  })

  it('R03 : commence avec une formule vide s’il n’y a aucune vente', () => {
    expect(saisieDepuis(undefined)).toMatchObject({ parts: '', formules: [{ nom: '', prix: '' }] })
  })
})

describe('La demande envoyée au serveur', () => {
  it('R04, R10 : écrit les heures à celle de Tahiti et les prix en entiers', () => {
    expect(preparerVente(SAISIE)).toEqual({
      plat: 'Poulet citron',
      dateVente: '2027-01-15',
      dateLimite: '2027-01-13T20:00:00-10:00',
      parts: 20,
      livraison: { fraisXpf: 100, offerteDes: 3 },
      formules: [{ nom: 'avec riz', prixXpf: 1000 }],
    })
  })

  it.each(['', '10,5', '-1', 'mille', '9'.repeat(400)])(
    'R10, R11 : laisse le serveur refuser « %s », sans en faire un autre nombre',
    (texte) => {
      const demande = preparerVente({ ...SAISIE, parts: texte, frais: texte, offerteDes: texte })

      expect(demande.parts).toBe(texte)
      expect(demande.livraison).toEqual({ fraisXpf: texte, offerteDes: texte || null })
    },
  )
})
