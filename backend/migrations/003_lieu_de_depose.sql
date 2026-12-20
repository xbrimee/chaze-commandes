-- L'endroit où déposer une livraison (R11). Un retrait à Maroe n'en a pas.
-- Il peut être vide pour une livraison : il est effacé après la vente (R15).
ALTER TABLE commande
  ADD COLUMN lieu_depose text,
  ADD CONSTRAINT commande_lieu_depose_check CHECK (remise <> 'maroe' OR lieu_depose IS NULL);
