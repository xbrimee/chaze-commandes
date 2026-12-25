import { Hono } from 'hono'
import type { Base } from '../base/base.ts'
import { marquerRemise, remettreEnAttente } from '../services/remise.ts'
import { lireId } from './lire-id.ts'

/** Sous `/api/gestion/`, qui vérifie la session avant (R14). Un geste renvoie les commandes à jour. */
export function gestionCommandes(base: Base) {
  return new Hono()
    .post('/:id/remise', async (c) => c.json(await marquerRemise(base, lireId(c))))
    .post('/:id/attente', async (c) => c.json(await remettreEnAttente(base, lireId(c))))
}
