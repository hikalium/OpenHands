import { describe, expect, it } from "vitest";
import useMetricsStore from "#/stores/metrics-store";
import { combineUsageMetrics } from "./conversation-metrics";

const usageToMetrics = Object.fromEntries(
  [
    ["default", 8000],
    ["condenser", 12_000],
  ].map(([id, tokens]) => [
    id,
    {
      accumulated_cost: 1,
      max_budget_per_task: null,
      accumulated_token_usage: {
        prompt_tokens: 20_000,
        completion_tokens: 100,
        cache_read_tokens: 200,
        cache_write_tokens: 300,
        context_window: 128_000,
        per_turn_token: Number(tokens),
      },
    },
  ]),
);

describe("combineUsageMetrics", () => {
  it("prefers the active context reading without changing billed totals", () => {
    const stats = combineUsageMetrics({
      usage_to_metrics: usageToMetrics,
      context_usage: { per_turn_token: 3000, context_window: 32_000 },
    });
    expect(stats.accumulated_cost).toBe(2);
    expect(stats.accumulated_token_usage).toEqual({
      prompt_tokens: 40_000,
      completion_tokens: 200,
      cache_read_tokens: 400,
      cache_write_tokens: 600,
      per_turn_token: 3000,
      context_window: 32_000,
    });
  });

  it("keeps the legacy gauge for servers without active context readings", () => {
    expect(
      combineUsageMetrics({ usage_to_metrics: usageToMetrics })
        .accumulated_token_usage?.per_turn_token,
    ).toBe(12_000);
  });

  it("keeps the compacted gauge when delayed telemetry reports older context", () => {
    const store = useMetricsStore.getState();
    store.resetMetrics();
    const emit = (tokens: number, revision: number, cost: number) =>
      store.setMetrics(
        {
          cost,
          max_budget_per_task: null,
          usage_breakdown: null,
          context_usage_revision: revision,
          usage: {
            prompt_tokens: 40_000 + cost,
            completion_tokens: 200,
            cache_read_tokens: 400,
            cache_write_tokens: 600,
            per_turn_token: tokens,
            context_window: 32_000,
          },
        },
        "c1",
      );
    emit(8000, 1, 2);
    emit(3000, 2, 2);
    emit(8000, 1, 3);
    expect(useMetricsStore.getState().usage).toMatchObject({
      per_turn_token: 3000,
      prompt_tokens: 40_003,
    });
    emit(3500, 3, 4);
    expect(useMetricsStore.getState().usage?.per_turn_token).toBe(3500);
    store.resetMetrics();
  });
});
