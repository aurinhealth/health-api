-- The owner's statistics v5 (2026-11-28): the price, currency, App Store
-- country and purchase vs renewal of each of Apple's notifications, for the
-- revenue estimate net of VAT (app-store.js recordStoreEvent). The app adds
-- them too when a write misses them.
ALTER TABLE store_events ADD COLUMN price INTEGER;
ALTER TABLE store_events ADD COLUMN currency TEXT;
ALTER TABLE store_events ADD COLUMN storefront TEXT;
ALTER TABLE store_events ADD COLUMN reason TEXT;
