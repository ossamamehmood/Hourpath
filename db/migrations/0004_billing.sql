-- HourPath 1.1: fixed-price projects and a 90-day screenshot default.
--
-- Additive only. Every existing project stays hourly, every existing
-- workspace keeps its own retention setting.

-- How a project is billed: by the hour (time x rate, as before) or one
-- agreed price for the whole project.
ALTER TABLE projects ADD COLUMN billing_type text NOT NULL DEFAULT 'hourly' CHECK (billing_type IN ('hourly','fixed'));
ALTER TABLE projects ADD COLUMN fixed_price_cents integer CHECK (fixed_price_cents >= 0);

-- New workspaces keep screenshots for 90 days unless they choose otherwise.
ALTER TABLE workspaces ALTER COLUMN screenshot_retention_days SET DEFAULT 90;
