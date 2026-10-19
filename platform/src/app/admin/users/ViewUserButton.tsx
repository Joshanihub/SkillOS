"use client";

import { useState } from "react";
import { Eye } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { UserDetailDialog } from "./AdminUsersClient";

type UserDetail = {
  id: string;
  name: string | null;
  email: string | null;
  githubHandle: string | null;
  role: string;
  accountStatus: "active" | "suspended";
  suspendedAt: string | null;
  suspensionReason: string | null;
  image: string | null;
  createdAt: string;
  subscription: {
    plan: string;
    status: string;
    currentPeriodEnd: string | null;
  } | null;
  _count: {
    apiKeys: number;
    contributions: number;
    orgMemberships: number;
    supportTickets: number;
  };
};

export function ViewUserButton({ userId }: { userId: string }) {
  const router = useRouter();
  const [showDialog, setShowDialog] = useState(false);
  const [user, setUser] = useState<UserDetail | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleClick() {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}`);
      if (!res.ok) throw new Error("Failed to fetch user");
      const data = await res.json();
      setUser(data);
      setShowDialog(true);
    } catch (err) {
      console.error("Failed to fetch user:", err);
    } finally {
      setLoading(false);
    }
  }

  function handleSuccess() {
    setShowDialog(false);
    router.refresh();
  }

  return (
    <>
      <button
        onClick={handleClick}
        disabled={loading}
        aria-label="View user details"
        style={{
          background: "transparent",
          border: "none",
          color: "var(--text-tertiary)",
          cursor: loading ? "wait" : "pointer",
          padding: "var(--space-2)",
          display: "inline-flex",
          alignItems: "center",
        }}
      >
        <Eye size={16} weight="duotone" />
      </button>
      {showDialog && user && (
        <UserDetailDialog
          user={user}
          onClose={() => setShowDialog(false)}
          onSuccess={handleSuccess}
        />
      )}
    </>
  );
}
