-- CreateTable
CREATE TABLE "ScoutReport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "teamId" TEXT,
    "name" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "riotIds" TEXT[],
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScoutReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchupNote" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "champion" TEXT NOT NULL,
    "opponent" TEXT NOT NULL DEFAULT '',
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MatchupNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Scrim" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "createdById" TEXT,
    "opponent" TEXT NOT NULL,
    "playedAt" TIMESTAMP(3) NOT NULL,
    "side" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "ourPicks" TEXT[],
    "ourBans" TEXT[],
    "theirPicks" TEXT[],
    "theirBans" TEXT[],
    "stats" JSONB NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Scrim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DraftPlan" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "createdById" TEXT,
    "name" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "picks" TEXT[],
    "bans" TEXT[],
    "enemyBans" TEXT[],
    "notes" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DraftPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StreamOverlay" (
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "options" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StreamOverlay_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "MetaLaneStat" (
    "patch" TEXT NOT NULL,
    "championId" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "minute" INTEGER NOT NULL,
    "games" INTEGER NOT NULL DEFAULT 0,
    "gold" INTEGER NOT NULL DEFAULT 0,
    "cs" INTEGER NOT NULL DEFAULT 0,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "goldDiff" INTEGER NOT NULL DEFAULT 0,
    "csDiff" INTEGER NOT NULL DEFAULT 0,
    "xpDiff" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MetaLaneStat_pkey" PRIMARY KEY ("patch","championId","role","minute")
);

-- CreateIndex
CREATE INDEX "ScoutReport_userId_createdAt_idx" ON "ScoutReport"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ScoutReport_teamId_idx" ON "ScoutReport"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "MatchupNote_userId_champion_opponent_key" ON "MatchupNote"("userId", "champion", "opponent");

-- CreateIndex
CREATE INDEX "Scrim_teamId_playedAt_idx" ON "Scrim"("teamId", "playedAt");

-- CreateIndex
CREATE INDEX "DraftPlan_teamId_idx" ON "DraftPlan"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "StreamOverlay_token_key" ON "StreamOverlay"("token");

-- AddForeignKey
ALTER TABLE "ScoutReport" ADD CONSTRAINT "ScoutReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScoutReport" ADD CONSTRAINT "ScoutReport_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchupNote" ADD CONSTRAINT "MatchupNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Scrim" ADD CONSTRAINT "Scrim_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DraftPlan" ADD CONSTRAINT "DraftPlan_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StreamOverlay" ADD CONSTRAINT "StreamOverlay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

