-- Share links: "All time" reports, and links the owner can copy again later.
-- Additive only: existing links keep working exactly as before.

-- An all-time link covers every day with tracked time, up to today, and keeps
-- growing as new time is tracked. date_from/date_to stay filled (the day the
-- link was made) so older code and constraints are unaffected.
ALTER TABLE share_links ADD COLUMN IF NOT EXISTS all_time boolean NOT NULL DEFAULT false;

-- The link's token, encrypted with the server key (AES-256-GCM, same vault as
-- screenshots), so people who manage links can copy it again. Lookups still
-- use token_hash only. Links made before this change have no copy and can't
-- be shown again.
ALTER TABLE share_links ADD COLUMN IF NOT EXISTS token_sealed bytea;
