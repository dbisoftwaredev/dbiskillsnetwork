import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ServiceUnavailableException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DatabaseService } from '../src/database';
import { AuthService } from '../src/auth/auth.service';
import nodemailer from 'nodemailer';
import { AuthEmailService } from '../src/auth/email.service';

test('transactional email selects SMTP first and falls back only when safe', async (t) => {
  const settings = {
    SMTP_ENABLED: 'true',
    SMTP_HOST: 'smtp.example.com',
    SMTP_PORT: '587',
    SMTP_USER: 'sender',
    SMTP_PASS: 'test-password',
    SMTP_SECURE: 'tls',
    SMTP_FROM_EMAIL: 'smtp@example.com',
    BREVO_API_KEY: 'test-key',
    BREVO_FROM_EMAIL: 'brevo@example.com',
  };
  const previous = Object.entries(settings).map(([key]) => [key, process.env[key]] as const);
  Object.assign(process.env, settings);
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const sendMail = t.mock.fn(async (_message: { text: string }) => {});
  const close = t.mock.fn();
  const createTransport = t.mock.method(nodemailer, 'createTransport', () => ({ sendMail, close }));
  const brevo = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 201 }));
  const email = new AuthEmailService();

  await email.sendVerificationEmail('member@example.com', 'verification-token');
  assert.match(sendMail.mock.calls[0].arguments[0].text, /\/auth\/verify-email\?token=verification-token/);
  assert.deepEqual(createTransport.mock.calls[0].arguments[0], {
    host: 'smtp.example.com', port: 587, secure: false, requireTLS: true,
    auth: { user: 'sender', pass: 'test-password' },
    connectionTimeout: 5_000, greetingTimeout: 5_000, socketTimeout: 10_000,
  });
  assert.equal(close.mock.callCount(), 1);
  assert.equal(brevo.mock.callCount(), 0);

  sendMail.mock.mockImplementationOnce(async () => { throw { command: 'CONN', code: 'ETIMEDOUT', timeoutType: 'CONNECT_TIMEOUT' }; });
  await email.sendMfaCode('member@example.com', '123456');
  assert.equal(brevo.mock.callCount(), 1);

  sendMail.mock.mockImplementationOnce(async () => { throw { command: 'CONN', code: 'ETIMEDOUT', timeoutType: 'SOCKET_TIMEOUT' }; });
  await assert.rejects(email.sendMfaCode('member@example.com', '123456'), /temporarily unavailable/);
  assert.equal(brevo.mock.callCount(), 1);

  process.env.SMTP_PORT = 'invalid';
  await email.sendMfaCode('member@example.com', '123456');
  assert.equal(brevo.mock.callCount(), 2);

  process.env.SMTP_ENABLED = 'false';
  await email.sendMfaCode('member@example.com', '123456');
  assert.equal(createTransport.mock.callCount(), 3);
  assert.equal(brevo.mock.callCount(), 3);

  delete process.env.BREVO_API_KEY;
  await assert.rejects(email.sendMfaCode('member@example.com', '123456'), /Email delivery is not configured/);
});

test('signup can retry after email delivery fails', async (t) => {
  let accountCreated = false;
  const db = {
    async transaction(callback: (tx: unknown) => Promise<unknown>) {
      return callback({
        insert: () => ({
          values: () => ({
            onConflictDoNothing: () => ({
              returning: async () => {
                if (accountCreated) return [];
                accountCreated = true;
                return [{ id: 'test-account' }];
              },
            }),
          }),
        }),
      });
    },
    delete: () => ({ where: async () => { accountCreated = false; } }),
  };
  const email = new AuthEmailService();
  const send = t.mock.method(email, 'sendVerificationEmail', async () => {});
  send.mock.mockImplementationOnce(async () => { throw new ServiceUnavailableException('Email delivery is not configured'); });
  const auth = new AuthService({ db } as unknown as DatabaseService, new JwtService(), email);
  const input = {
    email: 'member@example.com',
    password: 'test-password-123',
    termsAccepted: true,
    privacyAccepted: true,
    marketingOptIn: false,
  };

  await assert.rejects(auth.signUp(input), /Email delivery is not configured/);
  assert.equal(accountCreated, false);
  assert.deepEqual(await auth.signUp(input), { message: 'Check your email for a verification link' });
  assert.equal(accountCreated, true);
  assert.equal(send.mock.callCount(), 2);
});
