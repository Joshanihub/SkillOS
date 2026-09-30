-- AlterTable: Add billingInterval column to Subscription table
-- This column tracks whether a subscription is billed monthly or annually.

ALTER TABLE "Subscription" 
ADD COLUMN IF NOT EXISTS "billingInterval" TEXT NOT NULL DEFAULT 'monthly';
