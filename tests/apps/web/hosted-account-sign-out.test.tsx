// @vitest-environment jsdom
// Spec: spec/browser/hosted-account-sign-out.yaml
import assert from "node:assert/strict";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NavBar } from "@/components/nav-bar";

const router = vi.hoisted(() => ({replace:vi.fn(),refresh:vi.fn()}));
vi.mock("../../../apps/web/node_modules/next/navigation.js", () => ({useRouter: () => router}));
vi.mock("../../../apps/web/node_modules/next/headers.js", () => ({headers: async () => new Headers()}));
vi.mock("@/lib/hosted-auth", () => ({resolveHostedWorkspaceActor: async () => ({label:"Example taxpayer"})}));

const send = vi.fn<typeof fetch>();
let root: ReturnType<typeof createRoot>;
let container: HTMLDivElement;
beforeEach(() => {
  vi.stubEnv("TAX_ENGINE_DEPLOYMENT_MODE","hosted");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  vi.stubGlobal("ResizeObserver",class { observe() {} disconnect() {} });
  vi.stubGlobal("fetch",send);
  container=document.createElement("div");
  document.body.appendChild(container);
  root=createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks();
});

async function renderSignedIn() {
  const nav=await NavBar();
  await act(async () => root.render(nav));
  expect(container.textContent).toContain("Example taxpayer");
  expect(container.querySelector('a[href="/api/auth/sign-out"]')).toBeNull();
  const button=Array.from(container.querySelectorAll("button")).find(node => node.textContent === "Sign Out");
  assert.ok(button);
  return button;
}

it("only posts sign-out after the signed-in taxpayer activates the control",async () => {
  const button=await renderSignedIn();
  button.focus();
  button.dispatchEvent(new MouseEvent("mouseover",{bubbles:true}));
  expect(send).not.toHaveBeenCalled();
  send.mockResolvedValue(new Response(null,{status:200}));
  await act(async () => button.click());
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith("/api/auth/sign-out",expect.objectContaining({method:"POST",credentials:"same-origin"}));
  expect(router.replace).toHaveBeenCalledWith("/account?mode=sign-in");
  expect(router.refresh).toHaveBeenCalled();
});

it("keeps the signed-in navigation usable after a failed sign-out",async () => {
  const button=await renderSignedIn();
  send.mockResolvedValue(new Response(null,{status:503}));
  await act(async () => button.click());
  expect(button.disabled).toBe(false);
  expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/sign out/i);
  expect(router.replace).not.toHaveBeenCalled();
  send.mockResolvedValue(new Response(null,{status:200}));
  await act(async () => button.click());
  expect(router.replace).toHaveBeenCalledWith("/account?mode=sign-in");
});
