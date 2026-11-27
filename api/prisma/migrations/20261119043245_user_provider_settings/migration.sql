-- CreateTable
CREATE TABLE "UserProviderSettings" (
    "userId" UUID NOT NULL,
    "resendApiKeyEncrypted" TEXT,
    "mailFrom" TEXT,
    "telegramBotTokenEncrypted" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserProviderSettings_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "UserProviderSettings" ADD CONSTRAINT "UserProviderSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
