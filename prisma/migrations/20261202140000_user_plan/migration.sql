-- Offre (limites d'utilisation)
ALTER TABLE "User" ADD COLUMN "plan" TEXT NOT NULL DEFAULT 'FREE',
ADD COLUMN "planUntil" TIMESTAMP(3);
