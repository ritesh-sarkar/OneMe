import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import {
  accountProfileUpdateSchema,
  accountIdentitySchema,
  emailRequestSchema,
  loginSchema,
  normalizeUsername,
  onboardingSchema,
  registrationSchema,
  isDisposableEmail,
} from '../libs/auth-validation.js';
import { createAuthToken, hashAuthToken } from '../libs/auth-tokens.js';
import { consumeRateLimits, getTrustedClientIp } from '../libs/rate-limit.js';
import { readJsonBody } from '../libs/request-body.js';
import { createEmptyProfileData, profileDataSchema } from '../libs/profile-validation.js';
import { createPublicProfilePayload, getPublicContactMethods } from '../libs/public-profile.js';
import { normalizePublicUsername } from '../libs/public-username.js';
import { getCursorTheme } from '../libs/cursor-theme.js';
import { THEMES } from '../libs/themes.js';
import { escapeSearchTerm } from '../libs/discovery.js';
import { createAnalyticsVisitorHash, profileAnalyticsEventSchema } from '../libs/analytics-validation.js';
import {
  availableFlowFields,
  createFlowContactData,
  createFlowRequestSchema,
  getFlowFieldOptions,
  respondToFlowSchema,
} from '../libs/flow-validation.js';
import { generateVCard } from '../libs/vcard.js';
import { aiCopyRequestSchema, parseGeneratedAiCopy } from '../libs/ai-validation.js';
import { markAllNotificationsSchema, notificationActionSchema } from '../libs/notification-validation.js';
import { getVerifiedGoogleIdentity } from '../libs/google-auth.js';
import { getEmailTransportMode } from '../libs/brevo.js';
import { getRegistrationErrorMessage } from '../libs/registration-error.js';
import { getSafeReturnPath } from '../libs/return-url.js';
import {
  flowNearbyActionSchema,
  flowNearbyInviteSchema,
  flowNearbySignalBodySchema,
} from '../libs/flow-nearby-validation.js';
import { createNearbyTurnServer, parseNearbyTurnUrls } from '../libs/nearby-ice.js';
import {
  createResumePublicId,
  isAllowedCloudinaryResumeUrl,
  isAuthenticatedCloudinaryResumeUrl,
  isPdfResumeFormat,
} from '../libs/resume-delivery.js';
import { normalizeMongoUri } from '../libs/db.js';
import {
  escapeHtml,
  sanitizeSignatureUrl,
  getSignatureFields,
  buildSignatureHtml,
  DEFAULT_SIGNATURE_AVATAR,
} from '../libs/signature-html.js';
import { validateCsrfRequest, isCsrfExemptPath } from '../libs/csrf.js';
import { sanitizeCspUri, extractSanitizedCspReports } from '../libs/csp-report.js';
import {
  AUTH_RATE_LIMIT,
  getLoginErrorMessage,
  getLoginRateLimitPolicies,
  getRegistrationRateLimitPolicies,
} from '../libs/auth-rate-limits.js';

test('registration validates name, username, email, password, and rejects unexpected fields', () => {
  const parsed = registrationSchema.safeParse({
    name: 'Ritesh Sarkar',
    username: 'ritesh-sarkar',
    email: '  USER@Example.COM ',
    password: 'a secure password 123',
  });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.email, 'user@example.com');
  assert.equal(registrationSchema.safeParse({
    name: 'Ritesh',
    username: 'ritesh',
    email: 'user@example.com',
    password: 'a secure password 123',
    role: 'admin',
  }).success, false);
  assert.equal(registrationSchema.safeParse({
    name: 'Bad\nName',
    username: 'good-name',
    email: 'user@example.com',
    password: 'a secure password 123',
  }).success, false);
  assert.equal(registrationSchema.safeParse({
    name: 'Valid Name',
    username: 'invalid username',
    email: 'user@example.com',
    password: 'a secure password 123',
  }).success, false);
  assert.equal(registrationSchema.safeParse({
    name: 'Valid Name',
    username: '-invalid',
    email: 'user@example.com',
    password: 'a secure password 123',
  }).success, false);
  assert.equal(registrationSchema.safeParse({
    name: 'Valid Name',
    username: 'invalid-',
    email: 'user@example.com',
    password: 'a secure password 123',
  }).success, false);
  assert.equal(registrationSchema.safeParse({
    name: 'Valid Name',
    username: 'valid-name',
    email: 'user@example.com',
    password: 'short',
  }).success, false);
});

test('account profile updates validate names and unique public username format', () => {
  const parsed = accountProfileUpdateSchema.safeParse({
    name: '  Updated Member  ',
    username: 'updated-member-1',
  });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.name, 'Updated Member');
  assert.equal(parsed.data.username, 'updated-member-1');
  assert.equal(accountProfileUpdateSchema.safeParse({
    name: 'Valid Name',
    username: 'invalid username',
  }).success, false);
  assert.equal(accountProfileUpdateSchema.safeParse({
    name: 'A',
    username: 'valid-member',
  }).success, false);
  assert.equal(accountProfileUpdateSchema.safeParse({
    name: 'Valid Name',
    username: 'valid-member',
    role: 'admin',
  }).success, false);
});

test('Google identity validation remains independent of password-based signup fields', () => {
  assert.deepEqual(accountIdentitySchema.safeParse({
    name: 'Google Member',
    email: 'member@example.com',
  }).success, true);
});

test('onboarding requires a title and bio to complete but allows skipping', () => {
  assert.equal(onboardingSchema.safeParse({
    action: 'complete',
    title: 'Designer',
    bio: 'I build thoughtful digital experiences.',
    location: '',
    avatar: '',
  }).success, true);
  assert.equal(onboardingSchema.safeParse({
    action: 'complete',
    title: '',
    bio: '',
    location: '',
    avatar: '',
  }).success, false);
  assert.equal(onboardingSchema.safeParse({
    action: 'skip',
    title: '',
    bio: '',
    location: '',
    avatar: '',
  }).success, true);
});

test('login and password reset emails are validated and normalized', () => {
  const parsed = loginSchema.safeParse({ email: 'USER@Example.com', password: 'a password' });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.email, 'user@example.com');
  assert.equal(emailRequestSchema.safeParse({ email: 'invalid' }).success, false);
  assert.equal(loginSchema.safeParse({
    email: 'user@example.com',
    password: 'a password',
    ownerId: 'other-user',
  }).success, false);
});

test('registration errors explain rate-limit retry timing and preserve other API messages', () => {
  assert.equal(getRegistrationErrorMessage({
    status: 429,
    retryAfter: '997',
  }), 'Too many registration attempts. Please try again in 17 minutes.');
  assert.equal(getRegistrationErrorMessage({
    status: 429,
    retryAfter: '30',
  }), 'Too many registration attempts. Please try again in less than a minute.');
  assert.equal(getRegistrationErrorMessage({
    status: 429,
    retryAfter: null,
  }), 'Too many registration attempts. Please wait before trying again.');
  assert.equal(getRegistrationErrorMessage({
    status: 409,
    message: 'That username is already taken. Choose another one.',
  }), 'That username is already taken. Choose another one.');
});

test('signup and login allow five attempts per IP and email in a five-minute window', () => {
  assert.deepEqual(AUTH_RATE_LIMIT, { attempts: 5, windowSeconds: 300 });
  assert.deepEqual(getRegistrationRateLimitPolicies('127.0.0.1', 'user@example.com'), [
    {
      name: 'register-ip-v2',
      identity: '127.0.0.1',
      windowSeconds: 300,
      limit: 5,
    },
    {
      name: 'register-email-v2',
      identity: 'user@example.com',
      windowSeconds: 300,
      limit: 5,
    },
  ]);
  assert.deepEqual(getLoginRateLimitPolicies('127.0.0.1', 'user@example.com'), [
    {
      name: 'login-ip-v2',
      identity: '127.0.0.1',
      windowSeconds: 300,
      limit: 5,
    },
    {
      name: 'login-email-v2',
      identity: 'user@example.com',
      windowSeconds: 300,
      limit: 5,
    },
  ]);
  assert.equal(getLoginErrorMessage('RateLimited'), 'Too many sign-in attempts. Please wait up to 5 minutes before trying again.');
  assert.equal(
    getLoginErrorMessage('CredentialsSignin'),
    'Unable to sign in with those details. Check your credentials and email verification.',
  );
});

test('MongoDB URI normalization removes trailing database slashes and preserves query options', () => {
  assert.equal(
    normalizeMongoUri('mongodb://localhost:27017/oneme/'),
    'mongodb://localhost:27017/oneme',
  );
  assert.equal(
    normalizeMongoUri('mongodb://localhost:27017/oneme///?authSource=admin'),
    'mongodb://localhost:27017/oneme?authSource=admin',
  );
  assert.equal(
    normalizeMongoUri('mongodb://localhost:27017/?authSource=admin'),
    'mongodb://localhost:27017?authSource=admin',
  );
});

test('email delivery selects the matching Brevo API or SMTP credential type', () => {
  assert.equal(getEmailTransportMode({
    BREVO_API_KEY: 'xkeysib-example',
  }), 'api');
  assert.equal(getEmailTransportMode({
    BREVO_API_KEY: 'xsmtpsib-example',
    BREVO_SMTP_HOST: 'smtp-relay.brevo.com',
    BREVO_SMTP_PORT: '587',
    BREVO_SMTP_USER: 'sender@example.com',
    BREVO_SMTP_PASSWORD: 'smtp-password',
  }), 'smtp');
  assert.equal(getEmailTransportMode({
    BREVO_SMTP_HOST: 'smtp-relay.brevo.com',
    BREVO_SMTP_PORT: '587',
    BREVO_SMTP_USER: 'sender@example.com',
  }), 'unconfigured');
});

test('disposable email list rejects temporary mail and permits common providers', () => {
  assert.equal(isDisposableEmail('person@mailinator.com'), true);
  assert.equal(isDisposableEmail('person@gmail.com'), false);
});

test('username normalization produces a bounded URL-safe slug', () => {
  assert.equal(normalizeUsername('  Rités h Sarkar! '), 'rites-h-sarkar');
  assert.equal(normalizeUsername('!!!'), 'member');
  assert.ok(normalizeUsername('a'.repeat(100)).length <= 24);
});

test('login callback paths cannot redirect away from OneMe', () => {
  assert.equal(getSafeReturnPath('/exchange/qr/secure-token?step=review'), '/exchange/qr/secure-token?step=review');
  assert.equal(getSafeReturnPath('/dashboard/exchange/qr/secure-token?step=review'), '/dashboard/exchange/qr/secure-token?step=review');
  assert.equal(getSafeReturnPath('//example.com'), '/dashboard');
  assert.equal(getSafeReturnPath('https://example.com'), '/dashboard');
  assert.equal(getSafeReturnPath('/\\example.com'), '/dashboard');
});

test('public profile usernames safely decode the @-prefixed route segment', () => {
  assert.equal(normalizePublicUsername('@ritesh-sarkar-c331e2'), 'ritesh-sarkar-c331e2');
  assert.equal(normalizePublicUsername('%40ritesh-sarkar-c331e2'), 'ritesh-sarkar-c331e2');
  assert.equal(normalizePublicUsername(undefined), '');
  assert.equal(normalizePublicUsername('%E0%A4%A'), '');
});

test('cursor theme palette follows all eight themes and supports custom accents', () => {
  assert.equal(THEMES.length, 8);
  for (const theme of THEMES) {
    assert.deepEqual(getCursorTheme(theme.id), {
      accent: theme.accentColor,
      secondary: theme.secondaryColor,
    });
  }
  assert.deepEqual(getCursorTheme('cyberpunk', '#123456'), {
    accent: '#123456',
    secondary: THEMES[0].secondaryColor,
  });
  assert.deepEqual(getCursorTheme('unknown-theme'), {
    accent: THEMES[0].accentColor,
    secondary: THEMES[0].secondaryColor,
  });
});

test('auth tokens are cryptographically random and only expose a digest for storage', () => {
  const first = createAuthToken();
  const second = createAuthToken();
  assert.equal(first.token.length, 43);
  assert.notEqual(first.token, second.token);
  assert.equal(first.tokenHash, hashAuthToken(first.token));
  assert.notEqual(first.tokenHash, first.token);
});

test('client IP extraction only trusts Vercel proxy metadata in production', () => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    vercel: process.env.VERCEL,
  };
  process.env.NODE_ENV = 'production';
  process.env.VERCEL = '1';
  assert.equal(getTrustedClientIp(new Request('https://example.com', {
    headers: { 'x-vercel-forwarded-for': '203.0.113.8, 10.0.0.1' },
  })), '203.0.113.8');
  assert.equal(getTrustedClientIp(new Request('https://example.com', {
    headers: { 'x-forwarded-for': '198.51.100.10' },
  })), null);
  if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = previous.nodeEnv;
  if (previous.vercel === undefined) delete process.env.VERCEL;
  else process.env.VERCEL = previous.vercel;
});

test('local development falls back to loopback even if VERCEL is set in the shell', () => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    vercel: process.env.VERCEL,
  };
  process.env.NODE_ENV = 'development';
  process.env.VERCEL = '1';

  try {
    assert.equal(
      getTrustedClientIp(new Request('http://localhost:3000/api/auth/register')),
      '127.0.0.1',
    );
    assert.equal(
      getTrustedClientIp(new Request('http://localhost:3000/api/auth/register', {
        headers: { 'x-forwarded-for': '127.0.0.1' },
      })),
      '127.0.0.1',
    );
  } finally {
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.nodeEnv;
    if (previous.vercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previous.vercel;
  }
});

test('distributed rate limits send hashed identities and report blocked retries', async () => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    vercel: process.env.VERCEL,
    redisUrl: process.env.UPSTASH_REDIS_REST_URL,
    redisToken: process.env.UPSTASH_REDIS_REST_TOKEN,
    fetch: globalThis.fetch,
    consoleError: console.error,
  };
  process.env.NODE_ENV = 'test';
  delete process.env.VERCEL;
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';

  const results = [[0, 0], [1, 25]];
  globalThis.fetch = async (_url, options) => {
    const command = JSON.parse(options.body);
    assert.equal(command[0], 'EVAL');
    assert.equal(command[2], 1);
    assert.match(command[3], /^oneme:rate:login-email:[a-f0-9]{64}$/);
    assert.equal(command[3].includes('user@example.com'), false);
    const script = command[1];
    const preflightPosition = script.indexOf("redis.call('GET', key)");
    const rejectedReturnPosition = script.indexOf('return { blocked, retryAfter }');
    const incrementPosition = script.indexOf("redis.call('INCR', key)");
    assert.ok(preflightPosition >= 0);
    assert.ok(rejectedReturnPosition > preflightPosition);
    assert.ok(incrementPosition > rejectedReturnPosition);
    return new Response(JSON.stringify({ result: results.shift() }), { status: 200 });
  };

  try {
    const request = new Request('https://example.com');
    const policy = [{ name: 'login-email', identity: 'user@example.com', windowSeconds: 900, limit: 8 }];
    assert.deepEqual(await consumeRateLimits(request, policy), { ok: true, retryAfter: 1 });
    assert.deepEqual(await consumeRateLimits(request, policy), { ok: false, retryAfter: 25 });
  } finally {
    globalThis.fetch = previous.fetch;
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.nodeEnv;
    if (previous.vercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previous.vercel;
    if (previous.redisUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = previous.redisUrl;
    if (previous.redisToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = previous.redisToken;
  }
});

test('localhost development bypasses Redis rate limits without changing production behavior', async () => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    vercel: process.env.VERCEL,
    redisUrl: process.env.UPSTASH_REDIS_REST_URL,
    redisToken: process.env.UPSTASH_REDIS_REST_TOKEN,
    fetch: globalThis.fetch,
  };
  process.env.NODE_ENV = 'development';
  delete process.env.VERCEL;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('Redis should not be called for localhost development.');
  };

  try {
    const policy = [{
      name: 'register-ip-v2',
      identity: '127.0.0.1',
      windowSeconds: 300,
      limit: 5,
    }];
    assert.deepEqual(
      await consumeRateLimits(new Request('http://localhost:3000/api/auth/register'), policy),
      { ok: true, retryAfter: 1 },
    );
    assert.deepEqual(
      await consumeRateLimits(new Request('http://127.0.0.1:3000/api/auth/register'), policy),
      { ok: true, retryAfter: 1 },
    );
    assert.equal(fetchCalls, 0);

    process.env.NODE_ENV = 'production';
    const productionResult = await consumeRateLimits(
      new Request('https://localhost/api/auth/register'),
      policy,
    );
    assert.deepEqual(productionResult, {
      ok: false,
      unavailable: true,
      reason: 'missing_configuration',
    });
  } finally {
    globalThis.fetch = previous.fetch;
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.nodeEnv;
    if (previous.vercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previous.vercel;
    if (previous.redisUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = previous.redisUrl;
    if (previous.redisToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = previous.redisToken;
  }
});

test('distributed rate limits fail closed when the provider is unavailable', async () => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    vercel: process.env.VERCEL,
    redisUrl: process.env.UPSTASH_REDIS_REST_URL,
    redisToken: process.env.UPSTASH_REDIS_REST_TOKEN,
    fetch: globalThis.fetch,
  };
  process.env.NODE_ENV = 'test';
  delete process.env.VERCEL;
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
  globalThis.fetch = async () => {
    throw new Error('test provider failure');
  };
  const loggedErrors = [];
  console.error = (...args) => loggedErrors.push(args);

  try {
    const result = await consumeRateLimits(
      new Request('https://example.com'),
      [{ name: 'register-ip', identity: '127.0.0.1', windowSeconds: 60, limit: 2 }],
    );
    assert.deepEqual(result, {
      ok: false,
      unavailable: true,
      reason: 'request_failed',
    });
    assert.deepEqual(loggedErrors[0], [
      'Rate-limit provider request failed.',
      { error: 'Error', code: undefined },
    ]);
  } finally {
    globalThis.fetch = previous.fetch;
    console.error = previous.consoleError;
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.nodeEnv;
    if (previous.vercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previous.vercel;
    if (previous.redisUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = previous.redisUrl;
    if (previous.redisToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = previous.redisToken;
  }
});

test('request JSON reader enforces size limits and rejects malformed bodies', async () => {
  const valid = await readJsonBody(new Request('https://example.com', {
    method: 'POST',
    body: JSON.stringify({ email: 'user@example.com' }),
  }));
  assert.equal(valid.ok, true);
  assert.equal(valid.value.email, 'user@example.com');

  const oversized = await readJsonBody(new Request('https://example.com', {
    method: 'POST',
    body: JSON.stringify({ value: 'x'.repeat(50) }),
  }), 16);
  assert.deepEqual(oversized, { ok: false, status: 413 });

  const malformed = await readJsonBody(new Request('https://example.com', {
    method: 'POST',
    body: '{',
  }));
  assert.deepEqual(malformed, { ok: false, status: 400 });
});

test('profile payload validation strips unsafe structures and accepts an empty account profile', () => {
  const emptyProfile = createEmptyProfileData();
  assert.equal(profileDataSchema.safeParse(emptyProfile).success, true);
  assert.equal(emptyProfile.profile.privacy.allowAnalytics, false);

  const validProject = {
    id: 'proj_1',
    title: 'Portfolio',
    description: 'A project description',
    technologies: ['JavaScript'],
    image: '',
    githubUrl: 'https://github.com/example/project',
    liveUrl: '',
    status: 'Live',
    metrics: '',
  };
  const parsed = profileDataSchema.safeParse({
    ...emptyProfile,
    projects: [validProject],
    profile: { ...emptyProfile.profile, skills: [{ name: 'JavaScript', level: 'Advanced' }] },
  });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.projects[0].featured, false);
  assert.equal(parsed.data.projects[0].stars, 0);
  assert.equal(parsed.data.profile.skills[0].category, '');
  assert.equal(profileDataSchema.safeParse({
    ...emptyProfile,
    projects: [{ ...validProject, githubUrl: 'javascript:alert(1)' }],
  }).success, false);
  const credentials = profileDataSchema.safeParse({
    ...emptyProfile,
    certifications: [{
      id: 'cert_1',
      name: 'Design Systems',
      issuer: 'OneMe QA',
      issueDate: '2026',
      credentialId: '',
      verifyUrl: '',
      badge: '',
      image: 'https://res.cloudinary.com/example/image/upload/certificate.png',
    }],
    achievements: [{
      id: 'achievement_1',
      title: 'Design Showcase',
      organization: 'OneMe QA',
      date: '2026',
      description: 'Demo achievement',
      image: 'https://res.cloudinary.com/example/image/upload/award.png',
    }],
  });
  assert.equal(credentials.success, true);
  assert.equal(credentials.data.certifications[0].image.endsWith('certificate.png'), true);
  assert.equal(credentials.data.achievements[0].image.endsWith('award.png'), true);

  assert.equal(profileDataSchema.safeParse({
    ...emptyProfile,
    profile: { ...emptyProfile.profile, avatar: 'javascript:alert(1)' },
  }).success, false);
  assert.equal(profileDataSchema.safeParse({
    ...emptyProfile,
    profile: { ...emptyProfile.profile, banner: 'http://example.com/image.jpg' },
  }).success, false);
  assert.equal(profileDataSchema.safeParse({
    ...emptyProfile,
    profile: { ...emptyProfile.profile, isAdmin: true },
  }).success, false);
  assert.equal(profileDataSchema.safeParse({
    ...emptyProfile,
    ownerId: 'another-account',
  }).success, false);
});

test('profile analytics accepts only non-identifying event categories and hashes visitors per profile', () => {
  assert.equal(profileAnalyticsEventSchema.safeParse({
    eventType: 'link_click',
    target: 'Profile link',
  }).success, true);
  assert.equal(profileAnalyticsEventSchema.safeParse({
    eventType: 'link_click',
    target: 'https://private.example/path?token=secret',
  }).success, false);
  assert.equal(profileAnalyticsEventSchema.safeParse({
    eventType: 'contact_click',
    target: 'person@example.com',
  }).success, false);

  const ownerId = '507f1f77bcf86cd799439011';
  const secret = 'test-secret';
  const visitorHash = createAnalyticsVisitorHash(ownerId, '203.0.113.8', secret);
  assert.match(visitorHash, /^[a-f0-9]{64}$/);
  assert.equal(visitorHash.includes('203.0.113.8'), false);
  assert.equal(visitorHash, createAnalyticsVisitorHash(ownerId, '203.0.113.8', secret));
  assert.notEqual(visitorHash, createAnalyticsVisitorHash('507f1f77bcf86cd799439012', '203.0.113.8', secret));
});

test('OneMe Flow validates explicit sharing consent and only returns selected contact fields', () => {
  assert.equal(createFlowRequestSchema.safeParse({
    targetUsername: 'other-member',
    shareFields: ['email', 'phone'],
  }).success, true);
  assert.equal(createFlowRequestSchema.safeParse({
    targetUsername: '@other-member',
    shareFields: ['email'],
  }).success, false);
  assert.equal(createFlowRequestSchema.safeParse({
    targetUsername: 'other-member',
    shareFields: ['social:github', 'social:github'],
  }).success, false);
  assert.equal(createFlowRequestSchema.safeParse({
    targetUsername: 'other-member',
    shareFields: ['project:project-1', 'achievement:award-1'],
  }).success, true);
  assert.equal(createFlowRequestSchema.safeParse({
    targetUsername: 'other-member',
    shareFields: ['project:project-1', 'email<script>'],
  }).success, false);
  assert.equal(respondToFlowSchema.safeParse({
    action: 'accept',
    shareFields: [],
  }).success, false);
  assert.equal(respondToFlowSchema.safeParse({
    action: 'decline',
    shareFields: [],
  }).success, true);

  const account = {
    id: '507f1f77bcf86cd799439011',
    name: 'Member Name',
    username: 'member',
    email: 'member@example.com',
  };
  const profile = {
    title: 'Engineer',
    phone: '+1 555 0100',
    socials: [{
      id: 'github',
      label: 'GitHub',
      platform: 'github',
      url: 'https://github.com/member',
    }],
    resume: { fileName: 'resume.pdf', fileUrl: 'https://res.cloudinary.com/demo/raw/upload/resume.pdf' },
  };
  const resume = {
    publicId: 'oneme/507f1f77bcf86cd799439011/resume/0123456789abcdef0123456789abcdef.pdf',
    fileUrl: profile.resume.fileUrl,
    fileName: 'resume.pdf',
  };
  const data = {
    resume,
    projects: [{
      id: 'project-1',
      title: 'Personal site',
      description: 'Portfolio',
      technologies: ['React'],
      liveUrl: 'https://project.example',
    }],
    achievements: [{
      id: 'award-1',
      title: 'Community award',
      organization: 'Local group',
      date: '2025',
      description: 'Award details',
    }],
  };
  assert.deepEqual(
    availableFlowFields(account, profile, data),
    [
      'name',
      'title',
      'email',
      'phone',
      'social:github',
      'project:project-1',
      'achievement:award-1',
      'resume',
      'socials',
    ],
  );
  assert.deepEqual(createFlowContactData({ account, profile, fields: ['phone'], data }), {
    email: '',
    phone: '+1 555 0100',
    socials: [],
    resume: { fileName: '', fileUrl: '' },
    sharedFields: [{
      id: 'phone',
      label: 'Phone number',
      type: 'phone',
      value: '+1 555 0100',
    }],
  });

  assert.deepEqual(createFlowContactData({
    account,
    profile,
    fields: ['resume'],
    data,
  }).resume, {
    fileName: 'resume.pdf',
    fileUrl: '/api/profiles/member/resume',
  });
  const projectField = getFlowFieldOptions(account, profile, data)
    .find((field) => field.id === 'project:project-1');
  assert.equal(projectField.label, 'Project · Personal site');
  assert.equal(projectField.requestLabel, 'Project entry 1');
  assert.equal(projectField.details.liveUrl, 'https://project.example');
  const projectAndAchievement = createFlowContactData({
    account,
    profile,
    fields: ['social:github', 'project:project-1', 'achievement:award-1'],
    data,
  });
  assert.equal(projectAndAchievement.email, '');
  assert.equal(projectAndAchievement.phone, '');
  assert.deepEqual(projectAndAchievement.socials, [{
    label: 'GitHub',
    platform: 'GitHub',
    url: 'https://github.com/member',
  }]);
  assert.deepEqual(
    projectAndAchievement.sharedFields.map(({ id }) => id),
    ['social:github', 'project:project-1', 'achievement:award-1'],
  );
});

test('Nearby exchange validates peer IDs, authorized actions, and bounded WebRTC signaling', () => {
  const sessionId = '507f1f77bcf86cd799439011';
  const exchangeId = '507f1f77bcf86cd799439012';
  assert.equal(flowNearbyInviteSchema.safeParse({
    sessionId,
    targetSessionId: exchangeId,
  }).success, true);
  assert.equal(flowNearbyActionSchema.safeParse({ action: 'connected' }).success, false);
  assert.equal(flowNearbyActionSchema.safeParse({ action: 'connected', sessionId }).success, true);
  assert.equal(flowNearbySignalBodySchema.safeParse({
    action: 'send',
    sessionId,
    signalId: '4bf92f82-31d5-4c7f-9f4f-7d6a64c4c6d1',
    signal: {
      kind: 'offer',
      payload: { type: 'offer', sdp: 'v=0' },
    },
  }).success, true);
  assert.equal(flowNearbySignalBodySchema.safeParse({
    action: 'send',
    sessionId,
    signalId: '4bf92f82-31d5-4c7f-9f4f-7d6a64c4c6d1',
    signal: {
      kind: 'offer',
      payload: { type: 'offer', sdp: 'x'.repeat(16_001) },
    },
  }).success, false);
  assert.equal(flowNearbySignalBodySchema.safeParse({
    action: 'send',
    sessionId,
    signalId: '4bf92f82-31d5-4c7f-9f4f-7d6a64c4c6d1',
    signal: {
      kind: 'candidate',
      payload: {
        candidate: 'candidate:1',
        sdpMid: '0',
        sdpMLineIndex: 0,
        extra: 'unexpected',
      },
    },
  }).success, false);
});

test('Nearby ICE configuration validates TURN URLs and returns short-lived Coturn credentials', () => {
  assert.deepEqual(
    parseNearbyTurnUrls('turn:relay.example.test:3478?transport=udp, turns:relay.example.test:5349'),
    ['turn:relay.example.test:3478?transport=udp', 'turns:relay.example.test:5349'],
  );
  assert.throws(() => parseNearbyTurnUrls('https://relay.example.test'));
  const secret = 'turn-shared-test-secret';
  const now = 1_800_000_000_000;
  const server = createNearbyTurnServer(['turn:relay.example.test:3478'], secret, now);
  assert.match(server.username, /^1800000600:[a-f0-9]{24}$/);
  assert.equal(
    server.credential,
    createHmac('sha1', secret).update(server.username).digest('base64'),
  );
});

test('resume delivery accepts only Cloudinary raw assets and raw authenticated downloads', () => {
  const resumeOwnerId = '507f1f77bcf86cd799439011';
  const resumePublicId = createResumePublicId(
    resumeOwnerId,
    '0123456789abcdef0123456789abcdef',
  );
  assert.equal(
    resumePublicId,
    'oneme/507f1f77bcf86cd799439011/resume/0123456789abcdef0123456789abcdef.pdf',
  );
  assert.throws(() => createResumePublicId('not-an-account-id', 'not-a-token'));
  assert.equal(isAuthenticatedCloudinaryResumeUrl(
    `https://res.cloudinary.com/oneme-test/raw/authenticated/upload/v123/${resumePublicId}`,
    'oneme-test',
    resumePublicId,
  ), true);
  assert.equal(isAuthenticatedCloudinaryResumeUrl(
    `https://res.cloudinary.com/oneme-test/raw/authenticated/s--signed-delivery--/v123/${resumePublicId}`,
    'oneme-test',
    resumePublicId,
  ), true);
  assert.equal(isAuthenticatedCloudinaryResumeUrl(
    `https://res.cloudinary.com/oneme-test/raw/upload/v123/${resumePublicId}`,
    'oneme-test',
    resumePublicId,
  ), false);
  assert.equal(isAuthenticatedCloudinaryResumeUrl(
    `https://attacker.example/oneme-test/raw/authenticated/upload/${resumePublicId}`,
    'oneme-test',
    resumePublicId,
  ), false);
  const previous = cloudinary.config();
  try {
    cloudinary.config({
      cloud_name: 'oneme-test',
      api_key: 'test-key',
      api_secret: 'test-secret',
      secure: true,
    });
    const cloudinaryDeliveryUrl = cloudinary.url(resumePublicId, {
      resource_type: 'raw',
      type: 'authenticated',
      secure: true,
      sign_url: true,
    });
    assert.equal(isAuthenticatedCloudinaryResumeUrl(
      cloudinaryDeliveryUrl,
      'oneme-test',
      resumePublicId,
    ), true);
    const url = cloudinary.utils.private_download_url(
      resumePublicId,
      'pdf',
      {
        resource_type: 'raw',
        type: 'authenticated',
        expires_at: 1_800_000_060,
      },
    );
    assert.equal(new URL(url).pathname, '/v1_1/oneme-test/raw/download');
    assert.equal(new URL(url).searchParams.get('type'), 'authenticated');
    assert.equal(isAllowedCloudinaryResumeUrl(url, 'oneme-test'), true);
    assert.equal(
      isAllowedCloudinaryResumeUrl('https://api.cloudinary.com/v1_1/oneme-test/image/download', 'oneme-test'),
      false,
    );
    assert.equal(isAllowedCloudinaryResumeUrl('https://attacker.example/file.pdf', 'oneme-test'), false);
    assert.equal(
      isAllowedCloudinaryResumeUrl('https://res.cloudinary.com/oneme-test/raw/authenticated/upload/private.pdf', 'oneme-test'),
      true,
    );
  } finally {
    cloudinary.config(previous);
  }
});

test('resume upload accepts PDF metadata variants but rejects explicit non-PDF formats', () => {
  for (const format of ['pdf', ' PDF ', 'application/pdf', 'application/x-pdf', '', null, undefined]) {
    assert.equal(isPdfResumeFormat(format), true, `expected ${String(format)} to be accepted`);
  }
  for (const format of ['docx', 'application/msword', 'image/png', 1]) {
    assert.equal(isPdfResumeFormat(format), false, `expected ${String(format)} to be rejected`);
  }
});

test('vCard export escapes user-controlled line breaks to prevent injected properties', () => {
  const card = generateVCard({
    name: 'Member\r\nEMAIL:attacker@example.com',
    email: 'member@example.com',
    title: 'Engineer\nTEL:+1-555-0000',
    username: 'member',
  });
  assert.equal(card.includes('\r\nEMAIL:attacker@example.com'), false);
  assert.equal(card.includes('\r\nTEL:+1-555-0000'), false);
  assert.match(card, /\\nEMAIL:attacker@example.com/);
});

test('AI profile copy validates bounded prompts and structured model output', () => {
  assert.equal(aiCopyRequestSchema.safeParse({ prompt: 'A focused software engineer seeking product roles.' }).success, true);
  assert.equal(aiCopyRequestSchema.safeParse({ prompt: 'short' }).success, false);
  assert.equal(aiCopyRequestSchema.safeParse({
    prompt: 'A software engineer seeking product roles with a focus on design systems.',
    includeProfile: true,
  }).success, false);

  const parsed = parseGeneratedAiCopy(JSON.stringify({
    tagline: 'Building accessible products.',
    bio: 'A software engineer who creates accessible web applications.',
    cta: 'Let’s work together',
  }));
  assert.equal(parsed.success, true);
  assert.equal(parseGeneratedAiCopy('not json').success, false);
  assert.equal(parseGeneratedAiCopy(JSON.stringify({
    tagline: 'x'.repeat(201),
    bio: 'A professional bio.',
    cta: 'Contact me',
  })).success, false);
});

test('notification mutations accept only owner-scoped event identifiers', () => {
  assert.equal(notificationActionSchema.safeParse({
    id: '507f1f77bcf86cd799439011',
    event: 'incoming',
  }).success, true);
  assert.equal(notificationActionSchema.safeParse({
    id: 'not-an-object-id',
    event: 'response',
  }).success, false);
  assert.equal(notificationActionSchema.safeParse({
    id: '507f1f77bcf86cd799439011',
    event: 'incoming',
    ownerId: 'another-account',
  }).success, false);
  assert.equal(markAllNotificationsSchema.safeParse({ all: true }).success, true);
  assert.equal(markAllNotificationsSchema.safeParse({ all: false }).success, false);
});

test('Google OAuth accepts only verified, valid, non-disposable account identities', () => {
  assert.deepEqual(getVerifiedGoogleIdentity({
    email: '  MEMBER@EXAMPLE.COM ',
    email_verified: true,
    name: 'Member Name',
  }), {
    name: 'Member Name',
    email: 'member@example.com',
  });
  assert.equal(getVerifiedGoogleIdentity({
    email: 'member@example.com',
    email_verified: false,
    name: 'Member Name',
  }), null);
  assert.equal(getVerifiedGoogleIdentity({
    email: 'not-an-email',
    email_verified: true,
    name: 'Member Name',
  }), null);
  assert.equal(getVerifiedGoogleIdentity({
    email: 'member@mailinator.com',
    email_verified: true,
    name: 'Member Name',
  }), null);
});

test('public profile payload returns only published, privacy-approved contact fields', () => {
  const data = createEmptyProfileData();
  data.profile.isPublished = true;
  data.profile.phone = '+1 555 0100';
  data.profile.location = 'Public City';
  data.resume.summary = 'Private resume summary';

  const account = {
    id: '507f1f77bcf86cd799439011',
    name: 'Profile Owner',
    username: 'profile-owner',
    email: 'owner@example.com',
  };
  const privatePayload = createPublicProfilePayload(account, data);
  assert.equal(privatePayload.user.email, undefined);
  assert.equal(privatePayload.user.phone, undefined);
  assert.equal(privatePayload.user.location, '');
  assert.equal(privatePayload.resume, null);
  assert.equal(privatePayload.indexable, false);

  data.profile.privacy = {
    showEmail: true,
    showPhone: true,
    showLocation: true,
    showResume: true,
    searchEngineIndexing: true,
  };
  const publicPayload = createPublicProfilePayload(account, data);
  assert.equal(publicPayload.user.email, account.email);
  assert.equal(publicPayload.user.phone, data.profile.phone);
  assert.equal(publicPayload.user.location, data.profile.location);
  assert.equal(publicPayload.resume.summary, data.resume.summary);
  assert.equal(publicPayload.indexable, true);

  data.resume.publicId = 'oneme/507f1f77bcf86cd799439011/resume/0123456789abcdef0123456789abcdef.pdf';
  data.resume.fileUrl = 'https://res.cloudinary.com/demo/raw/authenticated/upload/oneme/507f1f77bcf86cd799439011/resume/0123456789abcdef0123456789abcdef.pdf';
  assert.equal(publicPayload.resume.fileUrl, '');
  const protectedResumePayload = createPublicProfilePayload(account, data);
  assert.equal(protectedResumePayload.resume.fileUrl, '/profile-owner/resume');
  assert.equal(protectedResumePayload.resume.fileUrl.includes('cloudinary'), false);

  data.profile.isPublished = false;
  assert.equal(createPublicProfilePayload(account, data), null);
});

test('public direct contact omits empty, whitespace-only, and malformed values', () => {
  assert.deepEqual(getPublicContactMethods({
    privacy: { showEmail: true, showPhone: true },
    email: '   ',
    phone: ' \t ',
  }), { email: '', phone: '' });
  assert.deepEqual(getPublicContactMethods({
    privacy: { showEmail: true, showPhone: true },
    email: 'not-an-email',
    phone: 'call me maybe',
  }), { email: '', phone: '' });
  assert.deepEqual(getPublicContactMethods({
    privacy: { showEmail: true, showPhone: true },
    email: '  member@example.com ',
    phone: ' +1 (555) 010-0200 ',
  }), { email: 'member@example.com', phone: '+1 (555) 010-0200' });
});

test('public profile payload omits content from sections hidden in the page builder', () => {
  const data = createEmptyProfileData();
  data.profile.isPublished = true;
  data.profile.bio = 'Hidden biography';
  data.profile.phone = '+1 555 0100';
  data.profile.socials = [{
    id: 'github',
    platform: 'github',
    label: 'GitHub',
    url: 'https://github.com/member',
    handle: 'member',
    featured: false,
  }];
  data.profile.skills = [{ name: 'Private skill', category: '', level: 'Expert' }];
  data.profile.customCta.text = 'Private invitation';
  data.profile.privacy.showEmail = true;
  data.profile.privacy.showPhone = true;
  data.profile.privacy.showResume = true;
  data.profile.sectionVisibility = {
    about: false,
    cta: false,
    socials: false,
    skills: false,
    projects: false,
    experience: false,
    education: false,
    certifications: false,
    achievements: false,
    resume: false,
    contact: false,
  };
  data.projects = [{
    id: 'hidden-project',
    title: 'Private project',
    description: '',
    technologies: [],
    image: '',
    githubUrl: '',
    liveUrl: '',
    status: '',
    featured: false,
    metrics: '',
    stars: 0,
  }];
  data.experience = [{
    id: 'hidden-role',
    role: 'Private role',
    company: '',
    location: '',
    period: '',
    description: '',
    highlights: [],
  }];
  data.education = [{
    id: 'hidden-school',
    institution: 'Private school',
    degree: '',
    period: '',
    location: '',
    grade: '',
    description: '',
  }];
  data.certifications = [{
    id: 'hidden-cert',
    name: 'Private certification',
    issuer: '',
    issueDate: '',
    credentialId: '',
    verifyUrl: '',
    badge: '',
  }];
  data.achievements = [{
    id: 'hidden-award',
    title: 'Private award',
    organization: '',
    date: '',
    description: '',
  }];
  data.resume.summary = 'Private resume content';
  data.resume.fileUrl = 'https://example.com/private-resume.pdf';

  const payload = createPublicProfilePayload({
    id: '507f1f77bcf86cd799439011',
    name: 'Profile Owner',
    username: 'profile-owner',
    email: 'owner@example.com',
  }, data);

  assert.equal(payload.user.bio, undefined);
  assert.equal(payload.user.customCta, undefined);
  assert.deepEqual(payload.user.socials, []);
  assert.deepEqual(payload.user.skills, []);
  assert.equal(payload.user.email, undefined);
  assert.equal(payload.user.phone, undefined);
  assert.deepEqual(payload.projects, []);
  assert.deepEqual(payload.experience, []);
  assert.deepEqual(payload.education, []);
  assert.deepEqual(payload.certifications, []);
  assert.deepEqual(payload.achievements, []);
  assert.equal(payload.resume, null);
});

test('discovery search terms escape regular-expression syntax', () => {
  assert.equal(escapeSearchTerm('.*[name]'), '\\.\\*\\[name\\]');
});

test('email signature helpers escape HTML payloads and block unsafe URL schemes', () => {
  assert.equal(
    escapeHtml('<svg/onload="alert(1)"> & \'x\''),
    '&lt;svg/onload=&quot;alert(1)&quot;&gt; &amp; &#39;x&#39;',
  );
  assert.equal(sanitizeSignatureUrl('javascript:alert(1)', 'fallback'), 'fallback');
  assert.equal(sanitizeSignatureUrl('data:text/html,<script>alert(1)</script>', 'fallback'), 'fallback');
  assert.equal(sanitizeSignatureUrl('//evil.example/avatar.png', 'fallback'), 'fallback');
  assert.equal(sanitizeSignatureUrl('https://evil.example/a\nb', 'fallback'), 'fallback');
  assert.equal(
    sanitizeSignatureUrl('https://res.cloudinary.com/demo/image/upload/avatar.png', 'fallback'),
    'https://res.cloudinary.com/demo/image/upload/avatar.png',
  );

  const maliciousProfile = {
    name: '"><img src=x onerror=alert(1)>',
    title: 'Dev <script>alert(2)</script>',
    location: 'Dhaka\'s Hub',
    email: 'a@b.com" onmouseover="alert(3)',
    phone: '+880 & <123>',
    avatar: 'javascript:alert(4)',
  };
  const fields = getSignatureFields(maliciousProfile, 'javascript:alert(5)');
  assert.equal(fields.avatar, DEFAULT_SIGNATURE_AVATAR);
  assert.equal(fields.pageUrl, '');

  const html = buildSignatureHtml(maliciousProfile, 'https://oneme.app/@alice?x="><script>');
  assert.equal(html.includes('<img src=x'), false);
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('javascript:'), false);
  assert.match(html, /&quot;&gt;&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /Dev &lt;script&gt;alert\(2\)&lt;\/script&gt;/);
  assert.match(html, /Dhaka&#39;s Hub/);
});

test('self-hosted production client IP extraction fails closed and ignores spoofed leftmost hops', () => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    vercel: process.env.VERCEL,
    header: process.env.TRUSTED_PROXY_IP_HEADER,
    hops: process.env.TRUSTED_PROXY_HOPS,
  };
  process.env.NODE_ENV = 'production';
  delete process.env.VERCEL;
  delete process.env.TRUSTED_PROXY_IP_HEADER;
  delete process.env.TRUSTED_PROXY_HOPS;

  try {
    // Unconfigured self-hosted prod must fail closed even if proxy headers are sent
    assert.equal(getTrustedClientIp(new Request('https://oneme.app', {
      headers: { 'x-forwarded-for': '198.51.100.10', 'x-real-ip': '198.51.100.11' },
    })), null);

    // Non-allowlisted header name must fail closed
    process.env.TRUSTED_PROXY_IP_HEADER = 'x-custom-spoof';
    assert.equal(getTrustedClientIp(new Request('https://oneme.app', {
      headers: { 'x-custom-spoof': '198.51.100.10' },
    })), null);

    // Configured x-forwarded-for selects from the right (trusted proxy hop)
    process.env.TRUSTED_PROXY_IP_HEADER = 'x-forwarded-for';
    process.env.TRUSTED_PROXY_HOPS = '1';
    assert.equal(getTrustedClientIp(new Request('https://oneme.app', {
      headers: { 'x-forwarded-for': '1.2.3.4, 203.0.113.9' },
    })), '203.0.113.9');

    // Multi-hop proxy (e.g. CDN + LB) picks the hop appended before internal proxy
    process.env.TRUSTED_PROXY_HOPS = '2';
    assert.equal(getTrustedClientIp(new Request('https://oneme.app', {
      headers: { 'x-forwarded-for': '1.2.3.4, 198.51.100.22, 10.0.0.5' },
    })), '198.51.100.22');
    assert.equal(getTrustedClientIp(new Request('https://oneme.app', {
      headers: { 'x-forwarded-for': '198.51.100.22' },
    })), null);

    // Invalid hop config or malformed IP must fail closed
    process.env.TRUSTED_PROXY_HOPS = '0';
    assert.equal(getTrustedClientIp(new Request('https://oneme.app', {
      headers: { 'x-forwarded-for': '198.51.100.22' },
    })), null);
    process.env.TRUSTED_PROXY_HOPS = '1';
    assert.equal(getTrustedClientIp(new Request('https://oneme.app', {
      headers: { 'x-forwarded-for': 'not-an-ip' },
    })), null);

    // Single-value header validates IPv6 and normalizes IPv4-mapped IPv6, rejects lists
    process.env.TRUSTED_PROXY_IP_HEADER = 'cf-connecting-ip';
    delete process.env.TRUSTED_PROXY_HOPS;
    assert.equal(getTrustedClientIp(new Request('https://oneme.app', {
      headers: { 'cf-connecting-ip': '::ffff:203.0.113.45' },
    })), '203.0.113.45');
    assert.equal(getTrustedClientIp(new Request('https://oneme.app', {
      headers: { 'cf-connecting-ip': '2001:db8::1' },
    })), '2001:db8::1');
    assert.equal(getTrustedClientIp(new Request('https://oneme.app', {
      headers: { 'cf-connecting-ip': '1.2.3.4, 203.0.113.45' },
    })), null);

    // Vercel mode also rejects malformed IP values
    process.env.VERCEL = '1';
    assert.equal(getTrustedClientIp(new Request('https://oneme.app', {
      headers: { 'x-vercel-forwarded-for': 'bad-value' },
    })), null);
  } finally {
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.nodeEnv;
    if (previous.vercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previous.vercel;
    if (previous.header === undefined) delete process.env.TRUSTED_PROXY_IP_HEADER;
    else process.env.TRUSTED_PROXY_IP_HEADER = previous.header;
    if (previous.hops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = previous.hops;
  }
});

test('CSRF validation protects mutating API routes while preserving auth and same-origin requests', () => {
  assert.equal(isCsrfExemptPath('/api/auth/callback/google'), true);
  assert.equal(isCsrfExemptPath('/api/csp-report'), true);
  assert.equal(isCsrfExemptPath('/api/profile'), false);

  assert.deepEqual(validateCsrfRequest(new Request('https://oneme.app/api/profile', {
    method: 'GET',
    headers: { origin: 'https://evil.example' },
  })), { ok: true });

  assert.deepEqual(validateCsrfRequest(new Request('https://oneme.app/api/auth/signin', {
    method: 'POST',
    headers: { origin: 'https://accounts.google.com', 'sec-fetch-site': 'cross-site' },
  })), { ok: true });

  assert.deepEqual(validateCsrfRequest(new Request('https://oneme.app/api/profile', {
    method: 'PUT',
    headers: { origin: 'https://oneme.app', 'sec-fetch-site': 'same-origin' },
  })), { ok: true });

  assert.deepEqual(validateCsrfRequest(new Request('https://oneme.app/api/profile', {
    method: 'PUT',
    headers: { origin: 'https://evil.example' },
  })), { ok: false, reason: 'invalid_origin', status: 403 });

  assert.deepEqual(validateCsrfRequest(new Request('https://oneme.app/api/profile', {
    method: 'PUT',
    headers: { origin: 'null' },
  })), { ok: false, reason: 'invalid_origin', status: 403 });

  assert.deepEqual(validateCsrfRequest(new Request('https://oneme.app/api/profile', {
    method: 'POST',
    headers: { 'sec-fetch-site': 'cross-site' },
  })), { ok: false, reason: 'cross_site_fetch_metadata', status: 403 });

  assert.deepEqual(validateCsrfRequest(new Request('https://oneme.app/api/connections', {
    method: 'DELETE',
    headers: { referer: 'https://evil.example/page' },
  })), { ok: false, reason: 'invalid_referer', status: 403 });

  // Simple HTML form Content-Types are rejected on mutating custom API routes
  assert.deepEqual(validateCsrfRequest(new Request('https://oneme.app/api/profile', {
    method: 'POST',
    headers: {
      origin: 'https://oneme.app',
      'content-type': 'application/x-www-form-urlencoded',
    },
  })), { ok: false, reason: 'disallowed_content_type', status: 415 });

  // Cookie-authenticated mutating request without Origin/Referer/Sec-Fetch-Site is blocked
  assert.deepEqual(validateCsrfRequest(new Request('https://oneme.app/api/profile', {
    method: 'PUT',
    headers: {
      cookie: '__Secure-next-auth.session-token=opaque-test-token',
      'content-type': 'application/json',
    },
  })), { ok: false, reason: 'missing_origin_context', status: 403 });

  // Cookie-authenticated mutating request WITH Sec-Fetch-Site: same-origin succeeds
  assert.deepEqual(validateCsrfRequest(new Request('https://oneme.app/api/profile', {
    method: 'PUT',
    headers: {
      cookie: '__Secure-next-auth.session-token=opaque-test-token',
      'sec-fetch-site': 'same-origin',
      'content-type': 'application/json',
    },
  })), { ok: true });

  // Non-browser client without cookie and without Origin/Referer/Sec-Fetch-Site is permitted
  assert.deepEqual(validateCsrfRequest(new Request('https://oneme.app/api/profile', {
    method: 'PUT',
  })), { ok: true });
});

test('CSP report sanitizer strips tokens and queries and bounds batch size', () => {
  assert.equal(sanitizeCspUri('https://oneme.app/verify-email?token=secret123#frag'), 'https://oneme.app/verify-email');
  assert.equal(sanitizeCspUri('inline'), 'inline');
  assert.equal(sanitizeCspUri('data:text/html,secret'), 'data:');

  const legacy = extractSanitizedCspReports({
    'csp-report': {
      disposition: 'report',
      'effective-directive': 'script-src-elem',
      'document-uri': 'https://oneme.app/verify-email?token=abc',
      'blocked-uri': 'https://evil.example/x.js?k=v',
      'source-file': 'https://oneme.app/app.js?t=1',
      'line-number': 12,
    },
  });
  assert.deepEqual(legacy, [{
    disposition: 'report',
    directive: 'script-src-elem',
    documentPath: 'https://oneme.app/verify-email',
    blockedUri: 'https://evil.example/x.js',
    sourceFile: 'https://oneme.app/app.js',
    lineNumber: 12,
  }]);

  const batched = extractSanitizedCspReports(
    Array.from({ length: 10 }, () => ({
      type: 'csp-violation',
      body: { effectiveDirective: 'style-src-elem', blockedURL: 'inline' },
    })),
  );
  assert.equal(batched.length, 5);
  assert.deepEqual(extractSanitizedCspReports('bad'), []);
});
