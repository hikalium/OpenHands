import { Archive } from "lucide-react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import type { ContextCompactionStatus } from "#/types/agent-server/core/events/conversation-state-event";
import { formatCompactTokenCount } from "#/utils/format-token-count";

export function CompactionStatusMessage({
  progress,
}: {
  progress: ContextCompactionStatus;
}) {
  const { t } = useTranslation("openhands");
  let message: string;
  if (progress.status === "completed") {
    const { before_tokens: before, after_tokens: after } = progress;
    message =
      before != null && after != null && after < before
        ? t(I18nKey.CONVERSATION$COMPACT_CONTEXT_COMPLETE, {
            saved: formatCompactTokenCount(before - after),
            before: formatCompactTokenCount(before),
            after: formatCompactTokenCount(after),
          })
        : t(I18nKey.CONVERSATION$COMPACT_CONTEXT_COMPLETE_NO_CHANGE);
  } else {
    message = t(
      progress.status === "started"
        ? I18nKey.CONVERSATION$COMPACT_CONTEXT_STARTED
        : I18nKey.CONVERSATION$COMPACT_CONTEXT_FAILED,
    );
  }
  return (
    <div
      className="flex items-center gap-2 py-1.5 text-sm text-muted"
      role="status"
      data-testid={`context-compaction-${progress.status}`}
    >
      <Archive className="size-4 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}
