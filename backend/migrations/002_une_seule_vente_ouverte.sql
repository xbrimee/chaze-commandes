-- L'index ne contient que les ventes ouvertes : une deuxième est refusée (R05).
CREATE UNIQUE INDEX vente_une_seule_ouverte ON vente (etat) WHERE etat = 'ouverte';
