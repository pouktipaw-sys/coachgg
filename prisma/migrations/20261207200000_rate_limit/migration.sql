-- Limiteur de débit partagé entre instances.
CREATE TABLE "RateLimitHit" (
    "key" TEXT NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RateLimitHit_pkey" PRIMARY KEY ("key","windowStart")
);

CREATE INDEX "RateLimitHit_windowStart_idx" ON "RateLimitHit"("windowStart");
