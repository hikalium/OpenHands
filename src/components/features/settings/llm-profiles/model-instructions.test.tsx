import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  InstructionReviewCard,
  ModelInstructionsEditor,
} from "./model-instructions";

const { review, decide, load, save } = vi.hoisted(() => ({
  review: vi.fn(),
  decide: vi.fn(),
  load: vi.fn(),
  save: vi.fn(),
}));
vi.mock("#/api/model-instructions-client", () => ({
  ModelInstructionsClient: class {
    review = review;
    decide = decide;
    load = load;
    save = save;
  },
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: String }) }));
const before = {
  model: "openai/abc",
  host: "one",
  revision: "old",
  target: "first",
  text: "old instruction",
};
const data = {
  id: "id",
  before,
  reason: "purpose",
  after: "<script>",
  diff_lines: [
    ["-", before.text],
    ["+", "<script>"],
  ],
  status: "pending",
};

describe("model instructions", () => {
  it.each(["reject", "approve"])(
    "only sends %s on an explicit decision",
    async (decision) => {
      decide.mockClear();
      review.mockResolvedValue(data);
      decide.mockResolvedValue({
        ...data,
        status: decision === "approve" ? "approved" : "rejected",
      });
      render(<InstructionReviewCard id="id" readOnly={false} />);
      await screen.findByText(/old instruction/);
      expect(screen.getByText(/<script>/)).toBeTruthy();
      expect(decide).not.toHaveBeenCalled();
      fireEvent.click(
        screen.getByRole("button", {
          name: decision === "approve" ? /ACCEPT/ : /REJECT/,
        }),
      );
      await screen.findByRole("status");
      expect(decide).toHaveBeenCalledExactlyOnceWith("id", decision);
      expect(screen.queryByRole("button")).toBeNull();
    },
  );
  it.each([
    ["stale", false],
    ["rejected", false],
    ["pending", true],
  ] as const)("disables %s in history", async (status, readOnly) => {
    review.mockResolvedValue({ ...data, status });
    render(<InstructionReviewCard id="id" readOnly={readOnly} />);
    await screen.findByText("purpose");
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("saves the loaded model revision, including intentional removal", async () => {
    load.mockResolvedValue(before);
    save.mockResolvedValue({});
    const onClose = vi.fn();
    render(<ModelInstructionsEditor name="demo" onClose={onClose} />);
    const box = await screen.findByDisplayValue(before.text);
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /SAVE/ }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(save).toHaveBeenCalledWith("demo", before, "");
  });
});
