import { expect, type APIResponse } from '@playwright/test';

/** The default CI deployment must deny private paper. A configured private rehearsal must deliver the blank. */
export async function checkPrivatePaperResponse(response: APIResponse): Promise<boolean> {
  const enabled = response.status() === 200;
  if (process.env.TAX_ENGINE_PRIVATE_PAPER_REHEARSAL === '1') {
    expect(response.status()).toBe(200);
  } else if (process.env.GITHUB_ACTIONS === 'true') {
    expect(response.status()).toBe(404);
  }
  expect(response.headers()['cache-control']).toBe('private, no-store');
  if (enabled) {
    expect(response.headers()['content-type']).toBe('application/pdf');
  } else {
    expect(response.status()).toBe(404);
    expect((await response.body()).byteLength).toBe(0);
  }
  return enabled;
}
