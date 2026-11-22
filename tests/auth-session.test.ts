import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as jose from 'jose';

const user = { userId: '10000000-0000-4000-8000-000000000001', email: 'teste@example.test' };
function session(secret?: string) {
  const env = { JWT_SECRET: secret };
  const output = ts.transpileModule(readFileSync(resolve('src/lib/auth.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const exports: { createToken?: (p: typeof user) => Promise<string>; verifyToken?: (t: string) => Promise<unknown> } = {};
  runInNewContext(output, { exports, TextEncoder, process: { env }, require: (name: string) => {
    if (name === 'jose') return jose;
    if (name === 'bcryptjs') return {};
    throw new Error('Unexpected dependency');
  } });
  return { env, sign: exports.createToken!, verify: exports.verifyToken! };
}

for (const secret of [undefined, '', 'caipo-secret-key-2024', 'short-key']) {
  test('missing or weak key cannot issue or validate sessions: '+String(secret), async () => {
    const api = session(secret);
    await assert.rejects(api.sign(user));
    assert.equal(await api.verify('arbitrary-cookie'), null);
  });
}
test('valid sessions work and rotation rejects previous cookies', async () => {
  const api = session('a'.repeat(64));
  const token = await api.sign(user);
  assert.equal((await api.verify(token) as typeof user).userId, user.userId);
  api.env.JWT_SECRET = 'b'.repeat(64);
  assert.equal(await api.verify(token), null);
});
test('known default key cannot forge a session under secure configuration', async () => {
  const token = await new jose.SignJWT(user).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('7d').sign(new TextEncoder().encode('caipo-secret-key-2024'));
  assert.equal(await session('a'.repeat(64)).verify(token), null);
});
test('unexpected algorithms, expired cookies and invalid claims are rejected', async () => {
  const secret = 'a'.repeat(64), api = session(secret), key = new TextEncoder().encode(secret);
  for (const claims of [{ ...user, userId: 'invalid' }, { ...user, email: '' }]) {
    const token = await new jose.SignJWT(claims).setProtectedHeader({alg:'HS256'}).setIssuedAt().setExpirationTime('1h').sign(key);
    assert.equal(await api.verify(token), null);
  }
  const expired = await new jose.SignJWT(user).setProtectedHeader({alg:'HS256'}).setIssuedAt().setExpirationTime('0s').sign(key);
  assert.equal(await api.verify(expired), null);
  const noExpiry = await new jose.SignJWT(user).setProtectedHeader({alg:'HS256'}).sign(key);
  assert.equal(await api.verify(noExpiry), null);
  const otherAlgorithm = await new jose.SignJWT(user).setProtectedHeader({alg:'HS384'}).setIssuedAt().setExpirationTime('1h').sign(key);
  assert.equal(await api.verify(otherAlgorithm), null);
});
