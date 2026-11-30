-- Moyennes de performance par rang, rôle et champion (comparaison « toi contre ton rang »).
CREATE TABLE "MetaBenchmark" (
    "patch" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "championId" INTEGER NOT NULL,
    "games" INTEGER NOT NULL DEFAULT 0,
    "csSum" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "csSq" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "goldSum" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "goldSq" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "dmgSum" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "dmgSq" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "visionSum" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "visionSq" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "kpSum" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "kpSq" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "deathsSum" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "deathsSq" DOUBLE PRECISION NOT NULL DEFAULT 0,
    CONSTRAINT "MetaBenchmark_pkey" PRIMARY KEY ("patch","role","championId")
);
