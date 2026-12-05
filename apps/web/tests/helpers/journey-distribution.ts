// Starts, seeds and reads a guided return under the self-host or hosted distribution, selected at runtime by the server's
// TAX_ENGINE_DEPLOYMENT_MODE (docs/self-hosting.md). Set PLAYWRIGHT_TAX_ENGINE_DISTRIBUTION=hosted when the server under test
// runs hosted, and PLAYWRIGHT_TAX_ENGINE_HOSTED_ACTOR=preview when it runs with the development-only
// TAX_ENGINE_HOSTED_PREVIEW_ACTOR_ID (hosted workspaces otherwise need a paid plan from Stripe checkout). Self-host keeps the guided draft under the return ID; hosted keeps it under the signed-in account, the return
// and the shell revision (apps/web/src/lib/hosted-workspace-browser-state.ts). Fictional account data only.
import { expect, type Page } from '@playwright/test';
import type { GuidedFlowState } from '../../src/lib/guided-interview-flow';
import { hostedGuidedDraftId, hostedGuidedModeKey } from '../../src/lib/hosted-workspace-browser-state';
import { parseHostedWorkspaceRevision } from '../../src/lib/hosted-workspace-revision';

export type Distribution = 'self-host' | 'hosted';
export const distribution: Distribution = process.env.PLAYWRIGHT_TAX_ENGINE_DISTRIBUTION === 'hosted' ? 'hosted' : 'self-host';
const previewActor = process.env.PLAYWRIGHT_TAX_ENGINE_HOSTED_ACTOR === 'preview';

const required = <T,>(value: T | null | undefined): T => { if (value == null) throw new Error('Fictional source required'); return value; };

/** Hosted: signs up a fictional account first (as apps/web/tests/hosted-happy-paths.spec.ts does), unless the server's preview actor is the owner. */
export async function startGuidedReturn(page: Page) {
  if (distribution === 'hosted' && !previewActor) {
    await page.goto('/account?mode=sign-up');
    await page.getByRole('textbox', { name: /^name$/i }).fill('Fictional Cross Lane');
    await page.getByRole('textbox', { name: /^email$/i }).fill(`cross-lane-${crypto.randomUUID()}@example.test`);
    await page.getByLabel(/^password$/i).fill('fictional-cross-lane-password');
    await page.getByRole('checkbox', { name: /i accept the terms of service/i }).check();
    await page.getByRole('button', { name: /create hosted account/i }).click();
    await expect(page).toHaveURL(/\/billing(?:\?.*)?$/i);
  }
  await page.goto('/returns/new');
  // Hosted creates the shell on the server first; a development server also compiles the route on first use.
  await expect(page).toHaveURL(/\/returns\/(?!new(?:[/?#]|$))[a-z0-9-]+(?:\?create=1)?$/i, { timeout: distribution === 'hosted' ? 60_000 : 5_000 });
  const id = required(new URL(page.url()).pathname.split('/').at(-1));
  if (distribution === 'self-host') {
    await expect.poll(() => page.evaluate(id => Boolean(JSON.parse(localStorage.getItem('tax-engine.return-workspaces.v1') ?? '{}').workspaces?.[id]), id)).toBe(true);
  } else {
    // A development server under load can take longer than the default 5 seconds to serve the new shell.
    await expect.poll(() => page.evaluate(async id => (await fetch(`/api/hosted/workspaces/${encodeURIComponent(id)}`)).status, id), { timeout: 30_000 }).toBe(200);
  }
  return id;
}

/** Writes the seeded current originals where this distribution's return screen reads its guided draft, then reloads. */
export async function seedGuidedState(page: Page, id: string, state: GuidedFlowState) {
  let modeKey = `tax-engine:guided-mode:${id}`;
  let draftKey = `tax-engine.guided-flow-state.v1:${id}`;
  if (distribution === 'hosted') {
    const workspace = await page.evaluate(async id => {
      const response = await fetch(`/api/hosted/workspaces/${encodeURIComponent(id)}`);
      if (!response.ok) throw new Error('Hosted workspace required');
      const body = await response.json() as { ownerScope?: { scopeKey?: string }; workspaceRevision?: unknown };
      return {
        owner: body.ownerScope?.scopeKey,
        revision: Object.hasOwn(body, 'workspaceRevision') ? body.workspaceRevision : response.headers.get('ETag'),
      };
    }, id);
    const owner = required(workspace.owner);
    const revision = required(parseHostedWorkspaceRevision(workspace.revision));
    modeKey = hostedGuidedModeKey(owner, id);
    // The workspace adapter stores the validated revision in its quoted wire format.
    draftKey = hostedGuidedDraftId(owner, id, `"${revision}"`).storageKey;
  }
  await page.evaluate(({ modeKey, draftKey, state }) => {
    localStorage.setItem(modeKey, 'true');
    localStorage.setItem(draftKey, JSON.stringify(state));
  }, { modeKey, draftKey, state });
  await page.reload();
}

/** Reads the guided draft this distribution saved for the return (hosted: the one current revision's draft). */
export async function savedGuidedState(page: Page, id: string): Promise<GuidedFlowState> {
  return page.evaluate(({ id, hosted }) => {
    const keys = Object.keys(localStorage).filter(key => hosted
      ? key.startsWith('tax-engine.hosted-guided-draft.v1:') && (JSON.parse(key.slice('tax-engine.hosted-guided-draft.v1:'.length)) as string[])[1] === id
      : key === `tax-engine.guided-flow-state.v1:${id}`);
    if (keys.length !== 1) throw new Error(`Exactly one saved guided draft required, found ${keys.length}`);
    return JSON.parse(localStorage.getItem(keys[0] ?? '') ?? 'null') as GuidedFlowState;
  }, { id, hosted: distribution === 'hosted' });
}
