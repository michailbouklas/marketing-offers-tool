-- CreateEnum
CREATE TYPE "CalendarIdeaCategory" AS ENUM ('food_day', 'holiday', 'local_event', 'charity', 'seasonal', 'trend', 'brand_moment');

-- AlterTable
ALTER TABLE "brand" ADD COLUMN     "color" TEXT;

-- AlterTable
ALTER TABLE "GeneratedCopy" ADD COLUMN     "calendarIdeaId" TEXT;

-- CreateTable
CREATE TABLE "CalendarIdea" (
    "id" TEXT NOT NULL,
    "brandId" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "weekStart" DATE NOT NULL,
    "category" "CalendarIdeaCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "angle" TEXT NOT NULL,
    "hashtags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sources" JSONB NOT NULL DEFAULT '[]',
    "score" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalendarIdea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarIdeaVote" (
    "id" SERIAL NOT NULL,
    "ideaId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarIdeaVote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CalendarIdea_weekStart_brandId_idx" ON "CalendarIdea"("weekStart", "brandId");

-- CreateIndex
CREATE INDEX "CalendarIdea_date_idx" ON "CalendarIdea"("date");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarIdeaVote_ideaId_userId_key" ON "CalendarIdeaVote"("ideaId", "userId");

-- CreateIndex
CREATE INDEX "GeneratedCopy_calendarIdeaId_idx" ON "GeneratedCopy"("calendarIdeaId");

-- AddForeignKey
ALTER TABLE "GeneratedCopy" ADD CONSTRAINT "GeneratedCopy_calendarIdeaId_fkey" FOREIGN KEY ("calendarIdeaId") REFERENCES "CalendarIdea"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarIdea" ADD CONSTRAINT "CalendarIdea_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarIdeaVote" ADD CONSTRAINT "CalendarIdeaVote_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "CalendarIdea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarIdeaVote" ADD CONSTRAINT "CalendarIdeaVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

