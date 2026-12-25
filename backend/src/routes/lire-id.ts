import type { Context } from 'hono'

/** Le numéro de l'adresse. Abîmé, il devient 0, qui ne désigne rien, et la base ne reçoit que des entiers. */
export function lireId(c: Context) {
  const texte = c.req.param('id') ?? ''
  return /^\d{1,9}$/.test(texte) ? Number(texte) : 0
}
