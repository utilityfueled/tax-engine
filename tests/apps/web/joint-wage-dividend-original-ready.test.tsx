// @vitest-environment jsdom
import React from "react";
import { expect, it, vi } from "vitest";
import { matches2026JointDividendOriginal, type JointWageDividend2026Confirmation } from "@/lib/guided-2026-joint-wage-dividend-preview";
import { useJointWageDividendOriginalReady } from "@/lib/use-joint-wage-dividend-original";
import { mountGuidedPanel } from "./guided-panel-dom";

vi.mock("@/lib/guided-2026-joint-wage-dividend-preview", () => ({ matches2026JointDividendOriginal: vi.fn() }));

const confirmation: JointWageDividend2026Confirmation = {
  observedThrough: "2026-12-03", sourcesSha256: "sources", documentsSha256: "documents",
  dividendOriginal: { documentId: "original", sha256: "bytes" },
};

function Estimate({ workspaceId }: { workspaceId: string }) {
  const ready = useJointWageDividendOriginalReady(confirmation, workspaceId);
  return <p>{ready ? "Estimate ready" : "Original requires verification"}</p>;
}

it("requires a new byte check on returning to a previous workspace", async () => {
  const matches = vi.mocked(matches2026JointDividendOriginal);
  matches.mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValueOnce(false);
  const panel = await mountGuidedPanel(<Estimate workspaceId="original-workspace" />);
  try {
    expect(panel.container.textContent).toBe("Estimate ready");
    await panel.render(<Estimate workspaceId="second-workspace" />);
    expect(panel.container.textContent).toBe("Original requires verification");
    await panel.render(<Estimate workspaceId="original-workspace" />);
    expect(matches).toHaveBeenCalledTimes(3);
    expect(panel.container.textContent).toBe("Original requires verification");
  } finally {
    await panel.dispose();
  }
});
