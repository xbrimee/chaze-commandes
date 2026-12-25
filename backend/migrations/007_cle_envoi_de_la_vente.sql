-- Un envoi reçu deux fois ne prépare qu'une vente (R17). Les ventes créées
-- autrement, comme la vente d'exemple, n'ont pas de clé.
ALTER TABLE vente ADD COLUMN cle_envoi uuid UNIQUE;
