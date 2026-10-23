ALTER TABLE "consortium_policies"
  ADD COLUMN "requireHardwareSigners" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "requireQuantumResistance" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "quantumPosture" TEXT NOT NULL DEFAULT 'CLASSICAL',
  ADD COLUMN "minimumPqcParameterSet" TEXT;

ALTER TABLE "consortium_policies"
  ADD CONSTRAINT "consortium_policies_quantumPosture_check"
    CHECK ("quantumPosture" IN ('CLASSICAL', 'HYBRID_TRANSITIONAL', 'POST_QUANTUM_STRICT')),
  ADD CONSTRAINT "consortium_policies_minimumPqcParameterSet_check"
    CHECK ("minimumPqcParameterSet" IS NULL OR "minimumPqcParameterSet" IN ('ML-DSA-44', 'ML-DSA-65', 'ML-DSA-87'));
