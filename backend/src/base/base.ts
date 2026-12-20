/** Ce dont les dépôts ont besoin pour interroger PostgreSQL. */
export type Connexion = {
  query<Ligne>(sql: string, valeurs?: unknown[]): Promise<{ rows: Ligne[] }>
  /** Pour un fichier SQL entier, sans valeur à transmettre. */
  exec(sql: string): Promise<unknown>
}

/**
 * Une base sait aussi ouvrir une transaction : si l'action échoue, rien n'est
 * gardé. Ces types évitent de dépendre de PGlite, qui ne sert qu'aux tests et
 * au développement.
 */
export type Base = Connexion & {
  transaction<Resultat>(action: (connexion: Connexion) => Promise<Resultat>): Promise<Resultat>
}
