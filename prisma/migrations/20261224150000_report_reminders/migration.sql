-- Which reminder about an open report was sent last (hours before the 24 hours
-- are up). New empty columns only, so the code already live carries on as it is.
ALTER TABLE "ChatReport" ADD COLUMN "remindedHours" INTEGER;
ALTER TABLE "ContentReport" ADD COLUMN "remindedHours" INTEGER;
