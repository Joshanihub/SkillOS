#!/usr/bin/env tsx
/**
 * Test Paystack Live Configuration
 * 
 * Verifies that live Paystack plans are accessible and configured correctly.
 * Does NOT create real transactions - only validates API connectivity and plan setup.
 * 
 * Usage: tsx scripts/test-paystack-live.ts
 */

import "dotenv/config";

const LIVE_PLANS = {
  PRO_MONTHLY: {
    code: "PLN_ry7u0f7g8v9zh38",
    amount: 1900,
    currency: "USD",
    interval: "monthly",
    name: "SkillOS Pro Monthly"
  },
  PRO_ANNUAL: {
    code: "PLN_7pcnvcnoolbtmlu",
    amount: 19000,
    currency: "USD",
    interval: "annually",
    name: "SkillOS Pro Annual"
  },
  TEAM_MONTHLY: {
    code: "PLN_gy3226dxaf1opn8",
    amount: 7900,
    currency: "USD",
    interval: "monthly",
    name: "SkillOS Team Monthly"
  },
  TEAM_ANNUAL: {
    code: "PLN_avihsh4wik19l2s",
    amount: 79000,
    currency: "USD",
    interval: "annually",
    name: "SkillOS Team Annual"
  }
};

interface PaystackPlan {
  id: number;
  name: string;
  plan_code: string;
  amount: number;
  interval: string;
  currency: string;
}

interface PaystackResponse<T> {
  status: boolean;
  message: string;
  data: T;
}

async function fetchPaystackPlans(secretKey: string): Promise<PaystackPlan[]> {
  const response = await fetch("https://api.paystack.co/plan", {
    headers: {
      "Authorization": `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Paystack API error: ${response.status} ${response.statusText}`);
  }

  const data = await response.json() as PaystackResponse<PaystackPlan[]>;
  
  if (!data.status) {
    throw new Error(`Paystack rejected request: ${data.message}`);
  }

  return data.data;
}

async function testPaystackConfiguration() {
  console.log("🔍 Testing Paystack Live Configuration\n");
  console.log("=" .repeat(80));

  // Check environment variables
  const secretKey = process.env.PAYSTACK_SECRET_KEY || process.env.PAYSTACK_API_KEY;
  const currency = process.env.PAYSTACK_CURRENCY;
  const billingEnabled = process.env.PAYSTACK_BILLING_ENABLED;

  console.log("\n📋 Environment Variables:");
  console.log(`  PAYSTACK_BILLING_ENABLED: ${billingEnabled}`);
  console.log(`  PAYSTACK_SECRET_KEY: ${secretKey ? (secretKey.startsWith("sk_live_") ? "✅ Live key" : "⚠️  Test key") : "❌ Missing"}`);
  console.log(`  PAYSTACK_CURRENCY: ${currency || "❌ Missing"}`);

  if (!secretKey) {
    console.error("\n❌ PAYSTACK_SECRET_KEY is not set!");
    process.exit(1);
  }

  if (!secretKey.startsWith("sk_live_")) {
    console.warn("\n⚠️  WARNING: Using test key, not live key!");
  }

  // Fetch plans from Paystack
  console.log("\n🌐 Fetching plans from Paystack API...");
  
  let plans: PaystackPlan[];
  try {
    plans = await fetchPaystackPlans(secretKey);
    console.log(`✅ Successfully fetched ${plans.length} plans from Paystack`);
  } catch (error) {
    console.error("\n❌ Failed to fetch plans from Paystack:");
    console.error(`   ${error instanceof Error ? error.message : "Unknown error"}`);
    process.exit(1);
  }

  // Verify each expected plan
  console.log("\n🔎 Verifying Plan Configuration:");
  console.log("=" .repeat(80));

  let allPassed = true;

  for (const [key, expected] of Object.entries(LIVE_PLANS)) {
    console.log(`\n📦 ${key}:`);
    console.log(`   Expected: ${expected.name} (${expected.code})`);
    
    const plan = plans.find(p => p.plan_code === expected.code);
    
    if (!plan) {
      console.error(`   ❌ Plan not found in Paystack!`);
      allPassed = false;
      continue;
    }

    // Verify details
    const checks = {
      "Name": plan.name === expected.name,
      "Amount": plan.amount === expected.amount,
      "Currency": plan.currency === expected.currency,
      "Interval": plan.interval === expected.interval,
    };

    for (const [field, passed] of Object.entries(checks)) {
      if (passed) {
        console.log(`   ✅ ${field}: ${(plan as any)[field.toLowerCase()]}`);
      } else {
        console.error(`   ❌ ${field}: Expected ${(expected as any)[field.toLowerCase()]}, got ${(plan as any)[field.toLowerCase()]}`);
        allPassed = false;
      }
    }
  }

  // Verify environment variable mapping
  console.log("\n🔗 Environment Variable Mapping:");
  console.log("=" .repeat(80));

  const envMappings = [
    { env: "PAYSTACK_PLAN_PRO_MONTHLY", expected: LIVE_PLANS.PRO_MONTHLY.code, amount: "PAYSTACK_AMOUNT_PRO_MONTHLY", expectedAmount: "1900" },
    { env: "PAYSTACK_PLAN_PRO_ANNUAL", expected: LIVE_PLANS.PRO_ANNUAL.code, amount: "PAYSTACK_AMOUNT_PRO_ANNUAL", expectedAmount: "19000" },
    { env: "PAYSTACK_PLAN_TEAM_MONTHLY", expected: LIVE_PLANS.TEAM_MONTHLY.code, amount: "PAYSTACK_AMOUNT_TEAM_MONTHLY", expectedAmount: "7900" },
    { env: "PAYSTACK_PLAN_TEAM_ANNUAL", expected: LIVE_PLANS.TEAM_ANNUAL.code, amount: "PAYSTACK_AMOUNT_TEAM_ANNUAL", expectedAmount: "79000" },
  ];

  for (const mapping of envMappings) {
    const actualCode = process.env[mapping.env];
    const actualAmount = process.env[mapping.amount];
    
    console.log(`\n${mapping.env}:`);
    
    if (actualCode === mapping.expected) {
      console.log(`   ✅ ${actualCode}`);
    } else {
      console.error(`   ❌ Expected: ${mapping.expected}`);
      console.error(`      Got:      ${actualCode || "(not set)"}`);
      allPassed = false;
    }

    if (actualAmount === mapping.expectedAmount) {
      console.log(`   ✅ ${mapping.amount}: ${actualAmount}`);
    } else {
      console.error(`   ❌ ${mapping.amount}: Expected ${mapping.expectedAmount}, got ${actualAmount || "(not set)"}`);
      allPassed = false;
    }
  }

  // Test transaction initialization (without completing)
  console.log("\n🧪 Testing Transaction Initialization (Dry Run):");
  console.log("=" .repeat(80));

  try {
    const testRef = `SKILLOS-TEST-${Date.now()}`;
    const response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: "test@skillos.test",
        plan: LIVE_PLANS.PRO_MONTHLY.code,
        reference: testRef,
        currency: "USD",
        callback_url: "https://founderskillos.xyz/dashboard/subscription",
        metadata: JSON.stringify({
          test: true,
          skillos_user_id: "test",
        }),
      }),
    });

    const data = await response.json() as PaystackResponse<any>;

    if (response.ok && data.status) {
      console.log(`✅ Transaction initialization successful!`);
      console.log(`   Reference: ${testRef}`);
      console.log(`   Authorization URL: ${data.data.authorization_url}`);
      console.log(`   ⚠️  DO NOT complete this test transaction`);
    } else {
      console.error(`❌ Transaction initialization failed:`);
      console.error(`   Status: ${response.status}`);
      console.error(`   Message: ${data.message}`);
      allPassed = false;
    }
  } catch (error) {
    console.error(`❌ Failed to test transaction initialization:`);
    console.error(`   ${error instanceof Error ? error.message : "Unknown error"}`);
    allPassed = false;
  }

  // Summary
  console.log("\n" + "=".repeat(80));
  console.log("\n📊 Test Summary:");
  console.log("=" .repeat(80));

  if (allPassed) {
    console.log("\n✅ All tests passed! Paystack live configuration is correct.");
    console.log("\n🚀 Next steps:");
    console.log("   1. Update Vercel environment variables with these plan codes");
    console.log("   2. Deploy to production");
    console.log("   3. Test with a real $19 transaction (then refund)");
  } else {
    console.error("\n❌ Some tests failed. Please fix the issues above.");
    process.exit(1);
  }
}

testPaystackConfiguration().catch((error) => {
  console.error("\n💥 Fatal error:", error);
  process.exit(1);
});
