CREATE TABLE "NativePushDevice" (
 "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL, "sessionId" TEXT NOT NULL, "secretHash" TEXT NOT NULL, "binding" TEXT NOT NULL,
 "token" TEXT NOT NULL, "platform" TEXT NOT NULL, "projectId" TEXT NOT NULL, "language" TEXT NOT NULL DEFAULT 'en', "sound" BOOLEAN NOT NULL DEFAULT false,
 "enabled" BOOLEAN NOT NULL DEFAULT true, "enabledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NativePushDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "NativePushDevice_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AuthSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NativePushDevice_token_key" ON "NativePushDevice"("token");
CREATE INDEX "NativePushDevice_userId_enabled_idx" ON "NativePushDevice"("userId", "enabled");
CREATE TABLE "NativePushDelivery" (
 "id" TEXT NOT NULL PRIMARY KEY, "deviceId" TEXT NOT NULL, "notificationId" TEXT NOT NULL, "userId" TEXT NOT NULL,
 "sessionId" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING', "attempts" INTEGER NOT NULL DEFAULT 0,
 "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "leaseUntil" TIMESTAMP(3), "ticketId" TEXT, "tokenHash" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "deliveredAt" TIMESTAMP(3),
 CONSTRAINT "NativePushDelivery_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "NativePushDevice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "NativePushDelivery_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NativePushDelivery_deviceId_notificationId_key" ON "NativePushDelivery"("deviceId", "notificationId");
CREATE INDEX "NativePushDelivery_status_availableAt_idx" ON "NativePushDelivery"("status", "availableAt");
