/** Vrai si une API répond sur ce port : la base de développement est alors déjà ouverte. */
export function apiEnMarche(port: number) {
  return fetch(`http://127.0.0.1:${port}/api/sante`, { signal: AbortSignal.timeout(1000) }).then(
    () => true,
    () => false,
  )
}
