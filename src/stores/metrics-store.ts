import { create } from "zustand";
import type { UsageBreakdownEntry } from "#/api/conversation-service/agent-server-conversation-service.types";

export interface MetricsState {
  cost: number | null;
  max_budget_per_task: number | null;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    cache_read_tokens: number;
    cache_write_tokens: number;
    context_window: number;
    per_turn_token: number;
  } | null;
  usage_breakdown: UsageBreakdownEntry[] | null;
  context_usage_revision?: number;
}

export interface MetricsStore extends MetricsState {
  sourceConversationId: string | null;
  setMetrics: (metrics: MetricsState, sourceConversationId: string) => void;
  resetMetrics: () => void;
}

const EMPTY_METRICS: MetricsState = {
  cost: null,
  max_budget_per_task: null,
  usage: null,
  usage_breakdown: null,
  context_usage_revision: undefined,
};

const useMetricsStore = create<MetricsStore>((set) => ({
  ...EMPTY_METRICS,
  sourceConversationId: null,
  setMetrics: (metrics, sourceConversationId) =>
    set((previous) => {
      const staleReading =
        sourceConversationId === previous.sourceConversationId &&
        (metrics.context_usage_revision ?? 0) <
          (previous.context_usage_revision ?? 0);
      if (staleReading && previous.usage && metrics.usage) {
        // The telemetry callback can enqueue a snapshot before compaction
        // finishes but publish it after the new context reading. Accept the
        // billing figures without letting its context meter roll back.
        return {
          ...metrics,
          sourceConversationId,
          context_usage_revision: previous.context_usage_revision,
          usage: {
            ...metrics.usage,
            per_turn_token: previous.usage.per_turn_token,
            context_window: previous.usage.context_window,
          },
        };
      }
      return {
        ...metrics,
        sourceConversationId,
        context_usage_revision: metrics.context_usage_revision,
      };
    }),
  resetMetrics: () => set({ ...EMPTY_METRICS, sourceConversationId: null }),
}));

// Dev-only console handle for inspecting the live WS metrics while
// debugging the usage meter (window.__OH_METRICS_STORE__.getState()).
// Gated on import.meta.env.DEV so it never reaches production builds.
if (typeof window !== "undefined" && import.meta.env.DEV) {
  (
    window as unknown as { __OH_METRICS_STORE__?: typeof useMetricsStore }
  ).__OH_METRICS_STORE__ = useMetricsStore;
}

export default useMetricsStore;
