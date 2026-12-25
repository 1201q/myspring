-- PostgreSQL-only: run explicitly as postgres after enable-spatial.sql.
-- Creates a compact, indexed serving snapshot for nationwide business name search
-- with hybrid indexing:
--   * btree (name_norm text_pattern_ops) for fast 2-character Korean prefix search
--   * GIN (name_norm gin_trgm_ops) for 3+ character substring search
--   * partial indexes (WHERE is_open) for the default open-businesses-only search
--   * GIST (geom) for region/area/dong bbox filtering (BitmapAnd with text indexes)
SET statement_timeout = '15min';
SET lock_timeout = '5s';

CREATE EXTENSION IF NOT EXISTS pg_trgm;
SET ROLE permit_map_app;

CREATE MATERIALIZED VIEW IF NOT EXISTS national_permit_search_doc AS
SELECT
    p.id,
    p.category_id,
    p.name,
    lower(regexp_replace(p.name, '\s+', '', 'g')) AS name_norm,
    p.business_type,
    p.road_address,
    p.lot_address,
    p.permitted_on,
    p.closed_on,
    (p.closed_on IS NULL) AS is_open,
    p.longitude,
    p.latitude,
    p.geom
FROM national_permit_map_point p;

CREATE UNIQUE INDEX IF NOT EXISTS ix_search_doc_id
    ON national_permit_search_doc (id);

CREATE INDEX IF NOT EXISTS ix_search_doc_open_prefix
    ON national_permit_search_doc (name_norm text_pattern_ops)
    WHERE is_open;

CREATE INDEX IF NOT EXISTS ix_search_doc_open_trgm
    ON national_permit_search_doc USING GIN (name_norm gin_trgm_ops)
    WHERE is_open;

CREATE INDEX IF NOT EXISTS ix_search_doc_all_prefix
    ON national_permit_search_doc (name_norm text_pattern_ops);

CREATE INDEX IF NOT EXISTS ix_search_doc_all_trgm
    ON national_permit_search_doc USING GIN (name_norm gin_trgm_ops);

CREATE INDEX IF NOT EXISTS ix_search_doc_geom
    ON national_permit_search_doc USING GIST (geom);

ANALYZE national_permit_search_doc;

-- Subsequent zero-downtime refreshes:
-- REFRESH MATERIALIZED VIEW CONCURRENTLY national_permit_search_doc;
-- ANALYZE national_permit_search_doc;
