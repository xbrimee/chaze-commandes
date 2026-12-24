import type { Connexion } from '../base/base.ts'

export async function ajouterSession(connexion: Connexion, empreinte: string, expireLe: Date) {
  await connexion.query('INSERT INTO session_gestion (empreinte, expire_le) VALUES ($1, $2)', [
    empreinte,
    expireLe,
  ])
}

export async function trouverSession(
  connexion: Connexion,
  empreinte: string,
): Promise<{ expireLe: Date } | null> {
  const { rows } = await connexion.query<{ expireLe: Date }>(
    'SELECT expire_le AS "expireLe" FROM session_gestion WHERE empreinte = $1',
    [empreinte],
  )
  return rows[0] ?? null
}

export async function supprimerSession(connexion: Connexion, empreinte: string) {
  await connexion.query('DELETE FROM session_gestion WHERE empreinte = $1', [empreinte])
}

export async function supprimerSessionsExpirees(connexion: Connexion, maintenant: Date) {
  await connexion.query('DELETE FROM session_gestion WHERE expire_le <= $1', [maintenant])
}
