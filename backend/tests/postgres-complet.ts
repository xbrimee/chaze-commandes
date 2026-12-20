import pg from 'pg'
import type { Base, Connexion } from '../src/base/base.ts'

function adapter(client: pg.Pool | pg.PoolClient): Connexion {
  return {
    async query<Ligne>(sql: string, valeurs?: unknown[]) {
      const { rows } = await client.query(sql, valeurs)
      return { rows: rows as Ligne[] }
    },
    exec: (sql) => client.query(sql),
  }
}

/** Un PostgreSQL complet, avec assez de connexions pour 30 clients à la fois. */
export function ouvrirPostgres(adresse: string) {
  const pool = new pg.Pool({ connectionString: adresse, max: 40 })

  const base: Base = {
    ...adapter(pool),
    async transaction(action) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const resultat = await action(adapter(client))
        await client.query('COMMIT')
        return resultat
      } catch (erreur) {
        await client.query('ROLLBACK')
        throw erreur
      } finally {
        client.release()
      }
    },
  }
  return { base, fermer: () => pool.end() }
}
