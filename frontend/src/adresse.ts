/** Le jeton d'une adresse /commande/<jeton>, ou null pour la page de la vente. */
export function jetonDeLAdresse(chemin: string): string | null {
  return /^\/commande\/([^/]+)\/?$/.exec(chemin)?.[1] ?? null
}

export const estGestion = (chemin: string) => /^\/gestion\/?$/.test(chemin)
