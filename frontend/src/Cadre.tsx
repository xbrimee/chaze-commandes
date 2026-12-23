import type { ReactNode } from 'react'

/** La photo du plat en fond, le logo en haut, et le contenu de la page. */
export function Cadre({ children, occupe = false }: { children: ReactNode; occupe?: boolean }) {
  return (
    <div className="cadre">
      <div className="photo" aria-hidden="true" />
      <header className="haut">
        <span className="logo" role="img" aria-label="Chaze" />
        <span className="lieu">Maroe, Huahine</span>
      </header>
      <main className="vue" aria-busy={occupe || undefined}>
        {children}
      </main>
    </div>
  )
}
