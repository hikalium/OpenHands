import { createContext, useContext } from "react";

/** The main chat transcript shows output without any disclosure controls. */
export const TranscriptExpansionContext = createContext(false);

export function useExpandedTranscript(): boolean {
  return useContext(TranscriptExpansionContext);
}
