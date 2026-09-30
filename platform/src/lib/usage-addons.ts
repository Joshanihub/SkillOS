/**
 * SkillOS Labs Inc Usage-Based Add-ons Management
 *
 * Handles additional features customers can purchase on top of their base plan.
 * Examples: extra MCP slots, priority support, custom skill deployments.
 */

import { Decimal } from "@prisma/client/runtime/library";
import { prisma } from "@/lib/prisma";

export type AddonType = "extra_mcp_slots" | "priority_support" | "custom_skills";

export interface AddonPricing {
  type: AddonType;
  name: string;
  description: string;
  unitPrice: Decimal; // USD per unit per month
  maxQuantity?: number;
}

// Define available add-ons with pricing
export const AVAILABLE_ADDONS: Record<AddonType, AddonPricing> = {
  extra_mcp_slots: {
    type: "extra_mcp_slots",
    name: "Extra MCP Server Slots",
    description: "Additional MCP server integration slots (5 per slot)",
    unitPrice: new Decimal("9.99"),
    maxQuantity: 10,
  },
  priority_support: {
    type: "priority_support",
    name: "Priority Support",
    description: "24/7 email and chat support with <2hr response time",
    unitPrice: new Decimal("29.99"),
    maxQuantity: 1,
  },
  custom_skills: {
    type: "custom_skills",
    name: "Custom Skill Deployment",
    description: "Deploy and host custom skills on the platform",
    unitPrice: new Decimal("49.99"),
    maxQuantity: 20,
  },
};

/**
 * Get active add-ons for a subscription.
 */
export async function getActiveAddons(subscriptionId: string) {
  return await prisma.usageAddon.findMany({
    where: {
      subscriptionId,
      deactivatedAt: null,
    },
  });
}

/**
 * Calculate total monthly add-on cost for a subscription.
 */
export async function calculateAddonCost(subscriptionId: string): Promise<number> {
  const addons = await getActiveAddons(subscriptionId);
  let total = 0;
  for (const addon of addons) {
    const pricing = AVAILABLE_ADDONS[addon.addonType as AddonType];
    if (pricing) {
      total += Number(addon.monthlyPriceUsd) * addon.quantity;
    }
  }
  return total;
}

/**
 * Add a usage-based add-on to a subscription.
 */
export async function addAddon(
  subscriptionId: string,
  addonType: AddonType,
  quantity: number
) {
  const pricing = AVAILABLE_ADDONS[addonType];
  if (!pricing) {
    throw new Error(`Unknown addon type: ${addonType}`);
  }

  if (pricing.maxQuantity && quantity > pricing.maxQuantity) {
    throw new Error(`Quantity exceeds maximum for ${addonType}: ${pricing.maxQuantity}`);
  }

  // Check if addon already exists
  const existing = await prisma.usageAddon.findFirst({
    where: {
      subscriptionId,
      addonType,
      deactivatedAt: null,
    },
  });

  if (existing) {
    // Update quantity
    return await prisma.usageAddon.update({
      where: { id: existing.id },
      data: { quantity },
    });
  }

  // Create new addon
  return await prisma.usageAddon.create({
    data: {
      subscriptionId,
      addonType,
      quantity,
      monthlyPriceUsd: pricing.unitPrice.mul(quantity),
    },
  });
}

/**
 * Remove (deactivate) an add-on from a subscription.
 */
export async function removeAddon(addonId: string) {
  return await prisma.usageAddon.update({
    where: { id: addonId },
    data: { deactivatedAt: new Date() },
  });
}

/**
 * Update add-on quantity.
 */
export async function updateAddonQuantity(addonId: string, newQuantity: number) {
  const addon = await prisma.usageAddon.findUnique({
    where: { id: addonId },
  });

  if (!addon) {
    throw new Error("Add-on not found");
  }

  const pricing = AVAILABLE_ADDONS[addon.addonType as AddonType];
  if (!pricing) {
    throw new Error(`Unknown addon type: ${addon.addonType}`);
  }

  if (pricing.maxQuantity && newQuantity > pricing.maxQuantity) {
    throw new Error(`Quantity exceeds maximum for ${addon.addonType}: ${pricing.maxQuantity}`);
  }

  return await prisma.usageAddon.update({
    where: { id: addonId },
    data: {
      quantity: newQuantity,
      monthlyPriceUsd: pricing.unitPrice.mul(newQuantity),
    },
  });
}

/**
 * Get pricing for an add-on type.
 */
export function getAddonPricing(addonType: AddonType): AddonPricing | null {
  return AVAILABLE_ADDONS[addonType] || null;
}

/**
 * List all available add-ons for display.
 */
export function listAvailableAddons(): AddonPricing[] {
  return Object.values(AVAILABLE_ADDONS);
}
