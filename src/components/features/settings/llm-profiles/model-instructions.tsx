import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { HttpError } from "@openhands/typescript-client";
import {
  ModelInstructionsClient,
  type Decision,
  type Instructions,
  type Review,
} from "#/api/model-instructions-client";
import { I18nKey } from "#/i18n/declaration";
import { ApiKeyModalBase } from "#/components/features/settings/api-key-modal-base";

const primary =
  "rounded-lg bg-contrast px-3 py-2 text-sm font-medium text-contrast-foreground disabled:opacity-50";
const secondary =
  "rounded-lg border border-tertiary px-3 py-2 text-sm text-contrast disabled:opacity-50";

function Target({ value }: { value: Instructions }) {
  const { t } = useTranslation("openhands");
  return (
    <div className="flex flex-col gap-1">
      <code className="break-all text-sm text-contrast">{value.model}</code>
      {value.host && (
        <code className="break-all text-xs text-muted">{value.host}</code>
      )}
      <p className="text-xs text-muted">
        {t(I18nKey.MODEL_INSTRUCTIONS$SCOPE)}
      </p>
    </div>
  );
}

export function ModelInstructionsEditor({
  name,
  onClose,
}: {
  name: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("openhands");
  const [client] = useState(() => new ModelInstructionsClient());
  const [current, setCurrent] = useState<Instructions>();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    let active = true;
    client
      .load(name)
      .then((value) => {
        if (active) {
          setCurrent(value);
          setText(value.text);
        }
      })
      .catch(() => {
        if (active) setError(t(I18nKey.COMMON$ERROR));
      });
    return () => {
      active = false;
    };
  }, [client, name, t]);
  const save = async () => {
    if (!current || busy) return;
    setBusy(true);
    try {
      await client.save(name, current, text);
      onClose();
    } catch (e) {
      setError(
        t(
          e instanceof HttpError && e.status === 409
            ? I18nKey.MODEL_INSTRUCTIONS$STALE
            : I18nKey.COMMON$ERROR,
        ),
      );
      setBusy(false);
    }
  };
  return (
    <ApiKeyModalBase
      isOpen
      title={t(I18nKey.MODEL_INSTRUCTIONS$TITLE)}
      initialFocusRef={input}
      onClose={busy ? undefined : onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className={secondary}
            disabled={busy}
            onClick={onClose}
          >
            {t(I18nKey.BUTTON$CANCEL)}
          </button>
          <button
            type="button"
            className={primary}
            disabled={busy || !current || text === current.text}
            onClick={save}
          >
            {t(I18nKey.BUTTON$SAVE)}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <strong className="break-all">{name}</strong>
        {current && <Target value={current} />}
        <textarea
          ref={input}
          aria-label={t(I18nKey.MODEL_INSTRUCTIONS$TITLE)}
          className="min-h-40 w-full rounded-lg border border-tertiary bg-transparent p-3 text-base text-contrast"
          readOnly={!current || busy}
          value={text}
          maxLength={8000}
          rows={8}
          onChange={(e) => setText(e.target.value)}
        />
        {error && <p role="alert">{error}</p>}
      </div>
    </ApiKeyModalBase>
  );
}

export function InstructionReviewCard({
  id,
  readOnly,
}: {
  id: string;
  readOnly: boolean;
}) {
  const { t } = useTranslation("openhands");
  const [client] = useState(() => new ModelInstructionsClient());
  const [review, setReview] = useState<Review>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    client
      .review(id)
      .then((value) => {
        if (active && value.id === id) setReview(value);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [client, id, attempt]);
  const decide = async (decision: Decision) => {
    if (busy || readOnly || review?.id !== id || review.status !== "pending")
      return;
    setBusy(true);
    try {
      setReview(await client.decide(id, decision));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const completed = {
    approved: I18nKey.MODEL_INSTRUCTIONS$APPROVED,
    rejected: I18nKey.EVENT$REJECTED,
    stale: I18nKey.MODEL_INSTRUCTIONS$STALE,
  };
  return (
    <section
      data-testid="instruction-review"
      className="my-3 flex min-w-0 flex-col gap-3 rounded-xl border border-tertiary p-4 text-sm text-contrast"
    >
      {review && review.id === id && (
        <>
          <strong>
            {t(
              review.status === "pending"
                ? I18nKey.MODEL_INSTRUCTIONS$QUESTION
                : I18nKey.MODEL_INSTRUCTIONS$TITLE,
            )}
          </strong>
          <Target value={review.before} />
          <p className="whitespace-pre-wrap break-words">{review.reason}</p>
          <pre
            dir="ltr"
            className="min-w-0 whitespace-pre-wrap break-all rounded-lg border border-tertiary py-1 text-xs leading-5"
          >
            {review.diff_lines.map(([sign, line], i) => (
              <span
                key={i}
                className={
                  sign === "+"
                    ? "block bg-success/15 px-2"
                    : sign === "-"
                      ? "block bg-danger/15 px-2"
                      : "block px-2 text-muted"
                }
              >
                {sign} {line.endsWith("\n") ? line.slice(0, -1) + " ↵" : line}
              </span>
            ))}
          </pre>
          {review.status !== "pending" && (
            <p role="status" className="font-medium">
              {t(completed[review.status])}
            </p>
          )}
          {!failed && !readOnly && review.status === "pending" && (
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className={secondary}
                disabled={busy}
                onClick={() => decide("reject")}
              >
                {t(I18nKey.MODEL_INSTRUCTIONS$REJECT)}
              </button>
              <button
                type="button"
                className={primary}
                disabled={busy}
                onClick={() => decide("approve")}
              >
                {t(I18nKey.MODEL_INSTRUCTIONS$ACCEPT)}
              </button>
            </div>
          )}
        </>
      )}
      {failed && (
        <div role="alert">
          {t(I18nKey.COMMON$ERROR)}{" "}
          <button
            type="button"
            className={secondary}
            onClick={() => {
              setFailed(false);
              setReview(undefined);
              setAttempt((v) => v + 1);
            }}
          >
            {t(I18nKey.BUTTON$RETRY)}
          </button>
        </div>
      )}
    </section>
  );
}
