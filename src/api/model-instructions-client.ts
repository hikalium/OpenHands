import { HttpClient } from "@openhands/typescript-client";
import { getAgentServerHttpClientOptions } from "./agent-server-client-options";

export interface Instructions {
  target: string;
  model: string;
  host: string;
  revision: string;
  text: string;
}

export type Decision = "approve" | "reject";

export interface Review {
  id: string;
  before: Instructions;
  after: string;
  reason: string;
  status: "pending" | "approved" | "rejected" | "stale";
  diff_lines: Array<["+" | "-" | " ", string]>;
}

const reviewPath = (id: string) =>
  `/api/profiles/instructions/reviews/${encodeURIComponent(id)}`;
const profilePath = (name: string) =>
  `/api/profiles/${encodeURIComponent(name)}/instructions`;

// These endpoints are local Agent Server extensions to the published profiles API.
export class ModelInstructionsClient extends HttpClient {
  constructor() {
    super(getAgentServerHttpClientOptions());
  }
  async load(name: string) {
    return (await this.get<Instructions>(profilePath(name))).data;
  }
  async save(name: string, current: Instructions, text: string) {
    return (
      await this.put<Instructions>(profilePath(name), {
        target: current.target,
        revision: current.revision,
        text,
      })
    ).data;
  }
  async review(id: string) {
    return (await this.get<Review>(reviewPath(id))).data;
  }
  async decide(id: string, decision: Decision) {
    return (await this.post<Review>(reviewPath(id), { decision })).data;
  }
}
