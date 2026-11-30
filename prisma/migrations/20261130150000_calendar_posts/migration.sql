-- CreateEnum
CREATE TYPE "CalendarPostChannel" AS ENUM ('instagram', 'facebook', 'tiktok');

-- CreateEnum
CREATE TYPE "CalendarPostFormat" AS ENUM ('post', 'carousel', 'reel', 'story', 'video');

-- CreateEnum
CREATE TYPE "CalendarPostPillar" AS ENUM ('promo_offer', 'product', 'occasion', 'community', 'behind_scenes', 'ugc_review');

-- CreateEnum
CREATE TYPE "CalendarPostStatus" AS ENUM ('planned', 'in_progress', 'ready', 'scheduled', 'posted', 'cancelled');

-- CreateTable
CREATE TABLE "CalendarPost" (
    "id" TEXT NOT NULL,
    "brandId" INTEGER NOT NULL,
    "publishDate" DATE NOT NULL,
    "publishTime" TEXT,
    "channel" "CalendarPostChannel" NOT NULL,
    "format" "CalendarPostFormat" NOT NULL,
    "pillar" "CalendarPostPillar" NOT NULL,
    "title" TEXT NOT NULL,
    "status" "CalendarPostStatus" NOT NULL DEFAULT 'planned',
    "ownerId" TEXT,
    "captionEl" TEXT,
    "captionEn" TEXT,
    "hashtags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "assetUrl" TEXT,
    "offerCode" TEXT,
    "paid" BOOLEAN NOT NULL DEFAULT false,
    "budgetEur" DECIMAL(10,2),
    "postUrl" TEXT,
    "reach" INTEGER,
    "engagements" INTEGER,
    "clicks" INTEGER,
    "notes" TEXT,
    "ideaId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarPost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CalendarPost_publishDate_brandId_idx" ON "CalendarPost"("publishDate", "brandId");

-- CreateIndex
CREATE INDEX "CalendarPost_ownerId_publishDate_idx" ON "CalendarPost"("ownerId", "publishDate");

-- CreateIndex
CREATE INDEX "CalendarPost_ideaId_idx" ON "CalendarPost"("ideaId");

-- AddForeignKey
ALTER TABLE "CalendarPost" ADD CONSTRAINT "CalendarPost_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarPost" ADD CONSTRAINT "CalendarPost_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarPost" ADD CONSTRAINT "CalendarPost_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "CalendarIdea"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarPost" ADD CONSTRAINT "CalendarPost_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

