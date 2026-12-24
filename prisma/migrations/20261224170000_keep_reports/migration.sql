-- A report stays when the member who made it deletes their account, or is
-- removed: it only stops saying who made it.
ALTER TABLE "ChatReport" ALTER COLUMN "reporterId" DROP NOT NULL;
ALTER TABLE "ChatReport" DROP CONSTRAINT "ChatReport_reporterId_fkey";
ALTER TABLE "ChatReport" ADD CONSTRAINT "ChatReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContentReport" ALTER COLUMN "reporterId" DROP NOT NULL;
ALTER TABLE "ContentReport" DROP CONSTRAINT "ContentReport_reporterId_fkey";
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
