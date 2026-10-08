"use client";

import { useState } from "react";
import { Warning } from "@phosphor-icons/react";
import {
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import styles from "./Analytics.module.css";

interface AnalyticsChartsProps {
  activationsByDay: Array<{ date: string; count: number }>;
  modelUsage: Array<{ model: string; count: number }>;
  alignmentByDay: Array<{ date: string; alignmentPct: number }>;
  initialRange: "7d" | "30d" | "90d" | "all";
}

const DATE_RANGES = [
  { value: "7d" as const, label: "Last 7 Days" },
  { value: "30d" as const, label: "Last 30 Days" },
  { value: "90d" as const, label: "Last 90 Days" },
  { value: "all" as const, label: "All Time" },
];

const CHART_COLORS = [
  "var(--accent)",
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ef4444",
  "#06b6d4",
  "#ec4899",
];

export default function AnalyticsCharts({
  activationsByDay: initialActivations,
  modelUsage: initialModelUsage,
  alignmentByDay: initialAlignment,
  initialRange,
}: AnalyticsChartsProps): React.JSX.Element {
  const [selectedRange, setSelectedRange] = useState<"7d" | "30d" | "90d" | "all">(initialRange);
  const [activationsByDay, setActivationsByDay] = useState(initialActivations);
  const [modelUsage, setModelUsage] = useState(initialModelUsage);
  const [alignmentByDay, setAlignmentByDay] = useState(initialAlignment);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRangeChange = async (range: "7d" | "30d" | "90d" | "all") => {
    if (range === selectedRange) return;

    setIsLoading(true);
    setSelectedRange(range);
    setError(null);

    try {
      const response = await fetch(`/api/admin/analytics/data?range=${range}`);
      if (!response.ok) throw new Error("Failed to fetch analytics data");

      const data = await response.json();
      setActivationsByDay(data.activationsByDay);
      setModelUsage(data.modelUsage);
      setAlignmentByDay(data.alignmentByDay);
    } catch (err) {
      console.error("[AnalyticsCharts] Failed to fetch data:", err);
      setError(err instanceof Error ? err.message : "Failed to load chart data");
    } finally {
      setIsLoading(false);
    }
  };

  // Calculate total for pie chart percentages
  const totalModelUsage = modelUsage.reduce((sum, item) => sum + item.count, 0);

  return (
    <div style={{ marginBottom: "var(--space-8)" }}>
      {/* Date Range Selector */}
      <div
        style={{
          display: "flex",
          gap: "var(--space-2)",
          marginBottom: "var(--space-6)",
          flexWrap: "wrap",
        }}
      >
        {DATE_RANGES.map(({ value, label }) => (
          <button
            key={value}
            onClick={() => handleRangeChange(value)}
            disabled={isLoading}
            className="btn"
            style={{
              fontSize: "var(--text-sm)",
              background: selectedRange === value ? "var(--accent)" : "var(--surface-1)",
              color: selectedRange === value ? "var(--bg-base)" : "var(--text-primary)",
              border: `1px solid ${selectedRange === value ? "var(--accent)" : "var(--surface-3)"}`,
              opacity: isLoading ? 0.6 : 1,
              cursor: isLoading ? "wait" : "pointer",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Error Banner */}
      {error && (
        <div
          style={{
            padding: "var(--space-4)",
            background: "rgba(239,68,68,0.12)",
            border: "1px solid rgba(239,68,68,0.3)",
            borderRadius: "var(--radius-md)",
            color: "#ef4444",
            fontSize: "var(--text-sm)",
            marginBottom: "var(--space-6)",
          }}
        >
          <Warning size={16} className="inline mr-1" />
          Failed to load analytics data. {error}
        </div>
      )}

      {/* Charts Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr",
          gap: "var(--space-6)",
        }}
      >
        {/* Activation Trend */}
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Activation Trend</h2>
          {activationsByDay.length === 0 ? (
            <p className={styles.empty}>No activation data for this period.</p>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={activationsByDay}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis
                  dataKey="date"
                  stroke="var(--text-tertiary)"
                  style={{ fontSize: "var(--text-xs)" }}
                />
                <YAxis
                  stroke="var(--text-tertiary)"
                  style={{ fontSize: "var(--text-xs)" }}
                />
                <Tooltip
                  contentStyle={{
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-default)",
                    borderRadius: "var(--radius-md)",
                    fontSize: "var(--text-sm)",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="count"
                  stroke="var(--accent)"
                  strokeWidth={2}
                  dot={{ fill: "var(--accent)" }}
                  name="Activations"
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </section>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr",
            gap: "var(--space-6)",
          }}
          className="two-col-charts"
        >
          {/* Model Usage Breakdown */}
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Model Usage Breakdown</h2>
            {modelUsage.length === 0 ? (
              <p className={styles.empty}>No model usage data for this period.</p>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie
                    data={modelUsage}
                    dataKey="count"
                    nameKey="model"
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    fill="var(--accent)"
                  >
                    {modelUsage.map((_, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={CHART_COLORS[index % CHART_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      background: "var(--bg-surface)",
                      border: "1px solid var(--border-default)",
                      borderRadius: "var(--radius-md)",
                      fontSize: "var(--text-sm)",
                    }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: "var(--text-sm)" }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </section>

          {/* Decision Alignment Trend */}
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Decision Alignment Trend</h2>
            {alignmentByDay.length === 0 ? (
              <p className={styles.empty}>No alignment data for this period.</p>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={alignmentByDay}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                  <XAxis
                    dataKey="date"
                    stroke="var(--text-tertiary)"
                    style={{ fontSize: "var(--text-xs)" }}
                  />
                  <YAxis
                    stroke="var(--text-tertiary)"
                    style={{ fontSize: "var(--text-xs)" }}
                    domain={[0, 100]}
                    tickFormatter={(value) => `${value}%`}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--bg-surface)",
                      border: "1px solid var(--border-default)",
                      borderRadius: "var(--radius-md)",
                      fontSize: "var(--text-sm)",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="alignmentPct"
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={{ fill: "#10b981" }}
                    name="AI/Human Alignment"
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </section>
        </div>
      </div>

      <style jsx>{`
        @media (min-width: 900px) {
          .two-col-charts {
            grid-template-columns: repeat(2, 1fr) !important;
          }
        }
      `}</style>
    </div>
  );
}
