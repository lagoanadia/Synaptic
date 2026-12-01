-- "Mis fallos": Repasar questions you got wrong, kept apart to correct.
CREATE TABLE "QuizMiss" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "pursuitId" TEXT NOT NULL,
    "item" JSONB NOT NULL,
    "streak" INTEGER NOT NULL DEFAULT 0,
    "misses" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "QuizMiss_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "QuizMiss_userId_key_key" ON "QuizMiss"("userId", "key");
CREATE INDEX "QuizMiss_userId_pursuitId_idx" ON "QuizMiss"("userId", "pursuitId");
ALTER TABLE "QuizMiss" ADD CONSTRAINT "QuizMiss_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
