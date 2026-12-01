-- Entité Wikidata d'une étape (« Q123 »), reprise du lieu ajouté depuis « Explorer la zone » ou
-- les incontournables ; NULL si inconnue (« À propos » cherche alors l'article par le nom).
ALTER TABLE steps ADD COLUMN wikidata TEXT;

-- Cache des incontournables (Wikidata SPARQL) : clé `<portée>:<case>` (ou `country:<pays>`),
-- lieux normalisés en JSON. Valable 30 jours ; seules les réponses complètes y sont rangées.
CREATE TABLE top_cache (
  key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);
