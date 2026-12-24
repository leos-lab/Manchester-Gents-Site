-- Browser subscriptions no longer save which phone or computer they are on
-- (nothing read it). Clears what was saved before. Data only: the column stays,
-- as code already live still writes to it.
UPDATE "WebPushSubscription" SET "userAgent" = NULL WHERE "userAgent" IS NOT NULL;
