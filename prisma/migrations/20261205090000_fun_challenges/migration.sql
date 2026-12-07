-- Défis entre amis (Espace détente).
CREATE TABLE "FunChallenge" (
    "id" TEXT NOT NULL,
    "game" TEXT NOT NULL,
    "seed" INTEGER NOT NULL,
    "creatorId" TEXT NOT NULL,
    "opponentId" TEXT NOT NULL,
    "creatorScore" INTEGER NOT NULL,
    "opponentScore" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "playedAt" TIMESTAMP(3),
    CONSTRAINT "FunChallenge_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FunChallenge_opponentId_playedAt_idx" ON "FunChallenge"("opponentId", "playedAt");
CREATE INDEX "FunChallenge_creatorId_createdAt_idx" ON "FunChallenge"("creatorId", "createdAt");

ALTER TABLE "FunChallenge" ADD CONSTRAINT "FunChallenge_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FunChallenge" ADD CONSTRAINT "FunChallenge_opponentId_fkey" FOREIGN KEY ("opponentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
