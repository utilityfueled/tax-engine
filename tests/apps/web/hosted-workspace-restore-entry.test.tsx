// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ReturnWorkspaceScreen } from "@/components/return-workspace-screen";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { mountGuidedPanel } from "./guided-panel-dom";

const workspaceId = "synthetic-recovery-return";
const ownerScope = {
  ownerId: "synthetic-recovery-owner",
  ownerLabel: null,
  scopeKey: "synthetic-recovery-scope",
};
const revision = '"00000000-0000-4000-8000-000000000001"';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  history.replaceState(null, "", "/");
});

function useHostedShell() {
  const workspace = createWorkspaceRecord(workspaceId, { storageMode: "hosted-postgres" });
  const request = vi.fn(async (_url: string, _options: RequestInit) => Response.json({
    availability: "ready", ownerScope, workspace, workspaceRevision: revision,
  }));
  vi.stubGlobal("fetch", request);
  return request;
}

it("offers device-only backup restoration when a saved hosted return opens on a fresh browser", async () => {
  const request = useHostedShell();
  const panel = await mountGuidedPanel(<ReturnWorkspaceScreen deploymentMode="hosted" workspaceId={workspaceId} />);
  try {
    expect(panel.container.textContent).toContain("This browser could not load the private copy of this hosted return.");
    expect(panel.container.textContent).not.toContain("Back up this return");
    await panel.expand("Restore an encrypted backup");
    expect(panel.container.querySelector('input[type="file"][accept=".json,application/json"]')).toBeInstanceOf(HTMLInputElement);
    expect(panel.container.textContent).toContain("Restores private answers and original documents as a new local return.");
    expect(request.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      [`/api/hosted/workspaces/${workspaceId}`, "GET"],
    ]);
  } finally {
    await panel.dispose();
  }
});

it("leaves the backup restore prompt out of a newly created hosted return", async () => {
  useHostedShell();
  const panel = await mountGuidedPanel(<ReturnWorkspaceScreen deploymentMode="hosted" workspaceId={workspaceId} createIfMissing />);
  try {
    expect(panel.container.textContent).toContain("Let's tailor your return");
    expect(panel.container.textContent).not.toContain("Restore an encrypted backup");
  } finally {
    await panel.dispose();
  }
});
