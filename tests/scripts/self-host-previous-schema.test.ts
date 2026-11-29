import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { normalizeCandidateImage, admitPreviousSchemaInput, assertPreviousRowsPreserved, materializeHistoricalSchemaSource, rehearsePreviousSchema } from '../../scripts/rehearse-self-host-previous-schema.mjs';
const revision = 'd32cb8cf3d607c643c4c7f7e1b845fcace61563f';
const candidateRevision = execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).trim();
const candidateImage = 'sha256:'+'a'.repeat(64);
const database = 'postgresql://ai_test@127.0.0.1:54321/postgres';

async function runReleasePreflight(previousRevision: string, options: { missingCommit?: boolean; expectedRevision?: string; candidateImageRevision?: string } = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), 'previous-schema-release-preflight-'));
  const calls = path.join(directory, 'compose-calls');
  const ports = path.join(directory, 'ports.mjs');
  try {
    const image = (sourceRevision: string) => [{ Id: candidateImage, Architecture: 'arm64',
      Config: { Labels: { 'org.opencontainers.image.revision': sourceRevision } } }];
    await writeFile(path.join(directory, 'docker'), `#!${process.execPath}
const args = process.argv.slice(2);
if (args[2] === 'image' && args[3] === 'inspect') {
  console.log(JSON.stringify(args[4] === 'previous-fixture' ? ${JSON.stringify(image(previousRevision))} : ${JSON.stringify(image(options.candidateImageRevision ?? candidateRevision))}));
} else if (args[2] === 'compose') {
  require('node:fs').appendFileSync(${JSON.stringify(calls)}, args.includes('up') ? 'up\\n' : 'cleanup\\n');
  process.exitCode = 88;
} else process.exitCode = 89;
`, { mode: 0o700 });
    if (options.missingCommit) await writeFile(path.join(directory, 'git'), '#!/bin/sh\nexit 128\n', { mode: 0o700 });
    // Simulate port allocation without opening listeners in the test process.
    await writeFile(ports, `import net from 'node:net';
import { syncBuiltinESMExports } from 'node:module';
let port = 40000;
net.createServer = () => ({ once() {}, listen(_, _host, ready) { ready(); },
  address() { return { port: port++ }; }, close(done) { done(); } });
syncBuiltinESMExports();
`);
    const result = spawnSync(process.execPath, ['--import', 'tsx', '--import', ports, 'scripts/rehearse-self-host-release.mjs', 'previous-fixture', 'candidate-fixture'], {
      encoding: 'utf8', timeout: 5_000,
      env: { PATH: `${directory}${path.delimiter}${process.env.PATH}`, TMPDIR: directory,
        DOCKER_HOST: 'unix:///tmp/local-release-preflight-fixture.sock', TAX_ENGINE_CONTAINER_RUNTIME: 'docker',
        ...(options.expectedRevision ? { PREVIOUS_REVISION: options.expectedRevision } : {}) },
    });
    if (result.error) throw result.error;
    return { status: result.status, stderr: result.stderr, compose: await readFile(calls, 'utf8').catch((error) => {
      if (error?.code === 'ENOENT') return '';
      throw error;
    }) };
  } finally { await rm(directory, { recursive: true, force: true }); }
}

describe('pinned previous-schema rehearsal', () => {
  it('rejects an unsupported previous image label before starting Compose', async () => {
    const result = await runReleasePreflight(candidateRevision);
    expect(result.status).toBe(1);
    expect(result.compose).toBe('');
    expect(result.stderr).toContain(`Previous image must use the supported schema baseline ${revision}`);
  });
  it('requires the pinned previous commit locally before starting Compose', async () => {
    const result = await runReleasePreflight(revision, { missingCommit: true });
    expect(result.status).toBe(1);
    expect(result.compose).toBe('');
    expect(result.stderr).toContain(`Make the supported previous schema commit ${revision} available locally`);
  });
  it('keeps the optional previous revision assertion before starting Compose', async () => {
    const result = await runReleasePreflight(revision, { expectedRevision: candidateRevision });
    expect(result.status).toBe(1);
    expect(result.compose).toBe('');
    expect(result.stderr).toContain('Previous image revision does not match PREVIOUS_REVISION');
  });
  it('admits the pinned previous image when its source is available locally', async () => {
    const result = await runReleasePreflight(revision);
    expect(result.compose).toBe('up\ncleanup\n');
    expect(result.stderr).toContain('Compose up failed (exit 88)');
  });
  it('rejects a candidate image from a different checkout before starting Compose', async () => {
    const result = await runReleasePreflight(revision, { candidateImageRevision: revision });
    expect(result.status).toBe(1);
    expect(result.compose).toBe('');
    expect(result.stderr).toContain('Candidate image revision must match this checkout');
  });
  it('admits only the existing loopback disposable database and immutable revision', () => {
    expect(admitPreviousSchemaInput(revision, database).port).toBe('54321');
    for (const value of ['postgresql://ai_test@external.invalid:54321/postgres', 'postgresql://ai_test:secret@127.0.0.1:54321/postgres', database+'?options=foreign', 'postgresql://other@127.0.0.1:54321/postgres', 'postgresql://ai_test@127.0.0.1/postgres', database.replace('/postgres','/unowned')]) expect(() => admitPreviousSchemaInput(revision, value)).toThrow();
    for (const value of ['main', revision+'\n', '../unowned']) expect(() => admitPreviousSchemaInput(value, database)).toThrow();
  });
  it('rejects malformed authentication without publishing its bytes or contacting PostgreSQL', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'previous-auth-test-'));
    const secret = 'PRIVATE-REHEARSAL-SENTINEL';
    const file = path.join(directory, 'pgpass');
    try {
      await writeFile(file, '127.0.0.1:54321:postgres:ai_test:'+secret+'\n', {mode:0o600});
      let message = '';
      try { await rehearsePreviousSchema({previousRevision:revision,candidateRevision,candidateImage,databaseUrl:database,pgPassFile:file}); }
      catch (error) { message=String(error); }
      expect(message).toContain('Expected generated private rehearsal authentication');
      expect(message).not.toContain(secret);
    } finally { await rm(directory,{recursive:true,force:true}); }
  });
  it('passes the validated file password to the schema client without a parent passfile', async () => {
    const require = createRequire(new URL('../../apps/web/package.json', import.meta.url));
    const { Client, Pool } = require('pg');
    const directory = await mkdtemp(path.join(tmpdir(), 'previous-schema-auth-test-'));
    const file = path.join(directory, 'pgpass');
    const syntheticPassword = 'b'.repeat(64);
    let passwordRetained = false;
    const query = vi.spyOn(Pool.prototype, 'query').mockImplementationOnce(function (this: { options: unknown }) {
      const client = new Client(this.options);
      passwordRetained = client.connectionParameters.password === syntheticPassword;
      return Promise.reject(new Error('Stop before opening a database connection'));
    });
    vi.stubEnv('PGPASSFILE', undefined);
    vi.stubEnv('PGPASSWORD', undefined);
    try {
      await writeFile(file, `127.0.0.1:54321:postgres:ai_test:${syntheticPassword}\n`, { mode: 0o600 });
      expect(admitPreviousSchemaInput(revision, database).password).toBe('');
      await expect(rehearsePreviousSchema({previousRevision: revision, candidateRevision, candidateImage, databaseUrl: database, pgPassFile: file}))
        .rejects.toThrow('verification failed during create-schema');
      expect(query).toHaveBeenCalledTimes(1);
      expect(passwordRetained).toBe(true);
    } finally {
      query.mockRestore();
      vi.unstubAllEnvs();
      await rm(directory, {recursive: true, force: true});
    }
  });
  it('normalizes Docker and Podman immutable image identities and rejects mutable references', () => {
    expect(normalizeCandidateImage('a'.repeat(64))).toBe(candidateImage);
    expect(normalizeCandidateImage(candidateImage)).toBe(candidateImage);
    for (const image of ['latest','a'.repeat(63),'sha256:'+'A'.repeat(64),candidateImage+'\n']) expect(() => normalizeCandidateImage(image)).toThrow();
  });
  it('rejects a candidate revision different from the checkout before opening authentication', async () => {
    await expect(rehearsePreviousSchema({previousRevision:revision,candidateRevision:'0'.repeat(40),candidateImage,databaseUrl:database,pgPassFile:'/not-read'})).rejects.toThrow('Candidate image revision must match this checkout');
  });
  it('reports the failed source stage without exposing credentials or Git stderr', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'previous-stage-test-'));
    const syntheticPassword = 'b'.repeat(64);
    const missingRevision = 'f'.repeat(40);
    const file = path.join(directory, 'pgpass');
    try {
      await writeFile(file, `127.0.0.1:54321:postgres:ai_test:${syntheticPassword}\n`, {mode: 0o600});
      const failure = await rehearsePreviousSchema({previousRevision: missingRevision, candidateRevision, candidateImage, databaseUrl: database, pgPassFile: file}).catch((error: unknown) => error);
      expect(String(failure)).toContain('verification failed during historical-source');
      expect(String(failure)).not.toContain(syntheticPassword);
      expect(String(failure)).not.toContain(missingRevision);
    } finally {
      await rm(directory, {recursive: true, force: true});
    }
  });
  it('rejects row loss, amount changes, owner exchange and added rows', () => {
    const before = { ledger: ['{"owner":"a","cents":"1.00"}', '{"owner":"b","cents":"2.00"}'] };
    expect(() => assertPreviousRowsPreserved(before, structuredClone(before))).not.toThrow();
    for (const after of [{ ledger: before.ledger.slice(0,1) }, { ledger: [before.ledger[0].replace('1.00','1.01'),before.ledger[1]] }, { ledger: [before.ledger[0].replace('"a"','"b"'),before.ledger[1]] }, { ledger: [...before.ledger, before.ledger[0]] }]) expect(() => assertPreviousRowsPreserved(before, after)).toThrow();
  });
  it('materializes exact old source and resolves contracts inside that old tree', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'previous-schema-test-'));
    try {
      const result = await materializeHistoricalSchemaSource(revision, directory);
      expect(Object.keys(result.files)).toHaveLength(4);
      for (const [file, record] of Object.entries(result.files)) {
        const original = execFileSync('git',['show',revision+':'+file]);
        expect(await readFile(path.join(directory,file))).toEqual(original);
        expect(record).toEqual({bytes:original.length,sha256:createHash('sha256').update(original).digest('hex')});
      }
      const config = JSON.parse(await readFile(result.config,'utf8'));
      expect(config.compilerOptions.paths['@tax-engine/contracts']).toEqual([path.join(directory,'packages/contracts/src/index.ts')]);
      await expect(materializeHistoricalSchemaSource(revision,directory)).rejects.toThrow();
    } finally { await rm(directory,{recursive:true,force:true}); }
  });
});
