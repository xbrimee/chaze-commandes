/**
 * Ce dont les dépôts ont besoin pour interroger PostgreSQL. Ils ne dépendent
 * pas de PGlite, qui ne sert qu'aux tests et au développement.
 */
export type Base = {
  query<Ligne>(sql: string, valeurs?: unknown[]): Promise<{ rows: Ligne[] }>
}
