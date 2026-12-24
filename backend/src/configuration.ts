/**
 * L'empreinte du mot de passe de la gestion, ou un texte vide si elle n'est pas
 * configurée : la gestion refuse alors toute connexion (D15). Une valeur
 * abîmée arrête le démarrage, sans être écrite : c'est peut-être le mot de passe.
 */
export function lireEmpreinte(valeur = '') {
  const empreinte = valeur.trim()
  if (empreinte && !/^[0-9a-f]{64}$/.test(empreinte)) {
    throw new Error(
      'GESTION_EMPREINTE doit être une empreinte de 64 signes. `npm run mot-de-passe` en donne une.',
    )
  }
  return empreinte
}
