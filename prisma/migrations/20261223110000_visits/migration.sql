-- Visites agrégées par jour (console Morjex).
CREATE TABLE "VisitDay" (
    "day" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,
    "visitors" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "VisitDay_pkey" PRIMARY KEY ("day","path")
);

CREATE TABLE "VisitorDay" (
    "day" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    CONSTRAINT "VisitorDay_pkey" PRIMARY KEY ("day","hash")
);
