// Phone-code sign-in: opt-in per admin, and no way round it once on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as bcrypt from 'bcrypt';
import { AuthService } from '../src/modules/auth/auth.service';
import { LoginAttempts } from '../src/modules/auth/login-attempts';
import { codeAt, matchStep, newSecret, seal, unseal } from '../src/modules/auth/totp';

const EMAIL = 'admin@prime.test';
const PASSWORD = 'right-password';
const stepNow = () => Math.floor(Date.now() / 30_000);

async function setup(serverSecret = 'server-secret') {
  const user: any = { id: 'u1', email: EMAIL, passwordHash: await bcrypt.hash(PASSWORD, 4), totpSecret: null, totpLastStep: 0 };
  const prisma: any = {
    websiteAdminUser: {
      findUnique: async ({ where }: any) => (where.email === EMAIL ? { ...user } : null),
      findUniqueOrThrow: async () => ({ ...user }),
      update: async ({ data }: any) => Object.assign(user, data),
      updateMany: async ({ where, data }: any) => {
        if (user.totpLastStep >= where.totpLastStep.lt) return { count: 0 };
        Object.assign(user, data);
        return { count: 1 };
      },
    },
    websiteAdminRefreshToken: { create: async () => ({}), deleteMany: async () => ({ count: 0 }) },
  };
  const config: any = { get: (_: string, d: string) => d, getOrThrow: () => serverSecret };
  const service = new AuthService(prisma, { signAsync: async () => 'access' } as any, config, new LoginAttempts());
  const turnOn = () => {
    const secret = newSecret();
    user.totpSecret = seal(secret, 'server-secret', 'u1');
    return secret;
  };
  return { service, user, turnOn };
}

const refusal = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (err: any) {
    return { status: err.getStatus(), twoStep: err.getResponse()?.twoStep };
  }
  return null;
};

test('codes match the published RFC 6238 examples', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  assert.equal(codeAt(secret, 1), '287082');
  assert.equal(codeAt(secret, 37037036), '081804');
  assert.equal(matchStep(secret, '287082', 59_000), 1);
  assert.equal(matchStep(secret, '287082', 200_000), null, 'too old');
});

test('an admin who has not turned it on signs in as before', async () => {
  const { service } = await setup();
  assert.equal((await service.login(EMAIL, PASSWORD)).accessToken, 'access');
});

test('once on, the password alone asks for a code, and only the right password does', async () => {
  const { service, turnOn } = await setup();
  const secret = turnOn();
  assert.deepEqual(await refusal(service.login(EMAIL, PASSWORD)), { status: 401, twoStep: true });
  assert.deepEqual(await refusal(service.login(EMAIL, 'nope')), { status: 401, twoStep: undefined });
  assert.equal((await service.login(EMAIL, PASSWORD, codeAt(secret, stepNow()))).accessToken, 'access');
});

test('a code works once', async () => {
  const { service, turnOn } = await setup();
  const code = codeAt(turnOn(), stepNow());
  await service.login(EMAIL, PASSWORD, code);
  assert.equal((await refusal(service.login(EMAIL, PASSWORD, code)))?.status, 401);
});

test('five wrong codes lock the account, and asking for the code never clears the count', async () => {
  const { service, turnOn } = await setup();
  const secret = turnOn();
  const good = codeAt(secret, stepNow());
  const wrong = String((Number(good) + 500_001) % 1_000_000).padStart(6, '0');
  for (let i = 0; i < 5; i++) {
    await refusal(service.login(EMAIL, PASSWORD));
    await refusal(service.login(EMAIL, PASSWORD, wrong));
  }
  assert.deepEqual(await refusal(service.login(EMAIL, PASSWORD, good)), { status: 401, twoStep: undefined });
});

test('turning it on needs the password and a working code; the key is stored encrypted', async () => {
  const { service, user } = await setup();
  const { secret } = service.startTwoStep(EMAIL);
  assert.match(secret, /^[A-Z2-7]{32}$/);
  assert.equal((await refusal(service.enableTwoStep('u1', 'nope', secret, codeAt(secret, stepNow()))))?.status, 400);
  assert.equal((await refusal(service.enableTwoStep('u1', PASSWORD, secret, codeAt(secret, stepNow() - 50))))?.status, 400);
  assert.equal(user.totpSecret, null);
  await service.enableTwoStep('u1', PASSWORD, secret, codeAt(secret, stepNow()));
  assert.ok(!user.totpSecret.includes(secret));
  assert.equal(unseal(user.totpSecret, 'server-secret', 'u1'), secret);
  assert.throws(() => unseal(user.totpSecret, 'server-secret', 'u2'), 'not usable on another account');
});

test('turning it off needs a code too', async () => {
  const { service, user, turnOn } = await setup();
  const secret = turnOn();
  assert.equal((await refusal(service.disableTwoStep('u1', PASSWORD, codeAt(secret, stepNow() - 50))))?.status, 400);
  assert.ok(user.totpSecret);
  await service.disableTwoStep('u1', PASSWORD, codeAt(secret, stepNow()));
  assert.equal(user.totpSecret, null);
});

test('if the server key changed the code is refused, never skipped', async () => {
  const { service, turnOn } = await setup('a-new-server-secret');
  const secret = turnOn();
  assert.equal((await refusal(service.login(EMAIL, PASSWORD, codeAt(secret, stepNow()))))?.status, 401);
});
