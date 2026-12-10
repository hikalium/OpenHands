import type {
  MetricsSnapshot,
  RuntimeConversationInfo,
  RuntimeConversationStats,
  TokenUsage,
} from "#/api/conversation-service/agent-server-conversation-service.types";

/**
 * TypeScript equivalent of the get_combined_metrics method from the Python SDK
 * Combines metrics from all LLM usage IDs in a conversation's stats
 */
export function combineUsageMetrics(
  stats:
    | {
        context_usage?: RuntimeConversationStats["context_usage"];
        context_usage_revision?: number;
        usage_to_metrics: Record<
          string,
          Pick<
            RuntimeConversationStats["usage_to_metrics"][string],
            | "accumulated_cost"
            | "max_budget_per_task"
            | "accumulated_token_usage"
          >
        >;
      }
    | null
    | undefined,
): MetricsSnapshot {
  if (!stats?.usage_to_metrics) {
    return {
      accumulated_cost: 0,
      max_budget_per_task: null,
      accumulated_token_usage: null,
    };
  }

  let totalCost = 0;
  let maxBudgetPerTask: number | null = null;
  let combinedTokenUsage: TokenUsage | null = null;

  // Iterate through all metrics and combine them
  for (const metrics of Object.values(stats.usage_to_metrics)) {
    // Add up costs
    totalCost += metrics.accumulated_cost;

    // Keep the max budget per task if any is set
    if (maxBudgetPerTask === null && metrics.max_budget_per_task !== null) {
      maxBudgetPerTask = metrics.max_budget_per_task;
    }

    // Combine token usage
    if (metrics.accumulated_token_usage) {
      if (combinedTokenUsage === null) {
        combinedTokenUsage = { ...metrics.accumulated_token_usage };
      } else {
        combinedTokenUsage = {
          prompt_tokens:
            combinedTokenUsage.prompt_tokens +
            metrics.accumulated_token_usage.prompt_tokens,
          completion_tokens:
            combinedTokenUsage.completion_tokens +
            metrics.accumulated_token_usage.completion_tokens,
          cache_read_tokens:
            combinedTokenUsage.cache_read_tokens +
            metrics.accumulated_token_usage.cache_read_tokens,
          cache_write_tokens:
            combinedTokenUsage.cache_write_tokens +
            metrics.accumulated_token_usage.cache_write_tokens,
          context_window: Math.max(
            combinedTokenUsage.context_window,
            metrics.accumulated_token_usage.context_window,
          ),
          per_turn_token: Math.max(
            combinedTokenUsage.per_turn_token,
            metrics.accumulated_token_usage.per_turn_token,
          ),
        };
      }
    }
  }

  if (stats.context_usage) {
    // The active prompt can shrink without another model call. Historical
    // usage ids and auxiliary calls must not override this reading.
    combinedTokenUsage = {
      prompt_tokens: 0,
      completion_tokens: 0,
      cache_read_tokens: 0,
      cache_write_tokens: 0,
      ...combinedTokenUsage,
      ...stats.context_usage,
    };
  }

  return {
    accumulated_cost: totalCost,
    max_budget_per_task: maxBudgetPerTask,
    accumulated_token_usage: combinedTokenUsage,
    ...(stats.context_usage_revision !== undefined && {
      context_usage_revision: stats.context_usage_revision,
    }),
  };
}

export function getCombinedMetrics(
  conversationInfo: RuntimeConversationInfo,
): MetricsSnapshot {
  return combineUsageMetrics(conversationInfo.stats);
}

/** The REST snapshot can be newer than the WS replay after reconnecting. */
export function preferNewerContextUsage(
  liveUsage: TokenUsage | null,
  liveRevision: number | undefined,
  snapshot: MetricsSnapshot | undefined,
): TokenUsage | null {
  const restUsage = snapshot?.accumulated_token_usage;
  if (
    !restUsage ||
    (snapshot.context_usage_revision ?? 0) <= (liveRevision ?? 0)
  ) {
    return liveUsage;
  }
  return {
    ...(liveUsage ?? restUsage),
    per_turn_token: restUsage.per_turn_token,
    context_window: restUsage.context_window,
  };
}
