import { Hono } from 'hono'

/** Permet de savoir si l'API répond, pour les tests et l'hébergeur. */
export const sante = new Hono().get('/', (c) => c.json({ statut: 'ok' }))
