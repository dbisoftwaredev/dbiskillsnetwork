import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RequestMethod } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { setupSwagger } from '../src/swagger';
import { BRAND_NAME } from '../src/brand';

test('Swagger serves the versioned API contract outside production and base route returns welcome JSON', async (t) => {
  const previousSecret = process.env.AUTH_ACCESS_TOKEN_SECRET;
  process.env.AUTH_ACCESS_TOKEN_SECRET = 'synthetic-swagger-test-secret-at-least-32-bytes';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.AUTH_ACCESS_TOKEN_SECRET;
    else process.env.AUTH_ACCESS_TOKEN_SECRET = previousSecret;
  });
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1', { exclude: [{ path: '/', method: RequestMethod.GET }] });
  setupSwagger(app, { NODE_ENV: 'test' });
  await app.listen(0, '127.0.0.1');

  try {
    const baseUrl = await app.getUrl();
    const welcomeRes = await fetch(new URL('/', baseUrl));
    assert.equal(welcomeRes.status, 200);
    const welcome = await welcomeRes.json() as {
      service: string;
      status: string;
      endpoints: { health: string; readiness: string };
      docs: { swaggerUi: string; openApiJson: string } | null;
    };
    assert.equal(welcome.service, `${BRAND_NAME} API`);
    assert.equal(welcome.status, 'ok');
    assert.equal(welcome.endpoints.health, '/api/v1/health');
    assert.equal(welcome.docs?.swaggerUi, '/api/docs');

    const launchRoutes = [
      '/api/v1/admin/programs/enrollment-requests',
      '/api/v1/opportunities/applications/me',
      '/api/v1/talent/profile/me/entries',
    ];
    for (const path of launchRoutes) {
      const result = await fetch(new URL(path, baseUrl));
      assert.equal(result.status, 401, path);
    }

    const response = await fetch(new URL('/api/docs-json', baseUrl));
    assert.equal(response.status, 200);
    const document = await response.json() as {
      info: { title: string };
      paths: Record<string, Record<string, {
        summary?: string;
        security?: Array<Record<string, string[]>>;
        requestBody?: { content?: Record<string, { schema?: { $ref?: string } }> };
      }>>;
      components: { schemas: Record<string, { properties?: Record<string, { pattern?: string }> }> };
    };
    assert.equal(document.info.title, `${BRAND_NAME} API`);
    const signup = document.paths['/api/v1/auth/signup']?.post;
    assert.equal(signup?.summary, 'Register an account and send an email verification link');
    assert.equal(signup?.requestBody?.content?.['application/json']?.schema?.$ref, '#/components/schemas/SignUpDto');
    assert.ok(document.components.schemas.SignUpDto.properties?.termsAccepted);
    assert.equal(document.components.schemas.SignUpDto.properties?.accountType, undefined);
    assert.equal(signup?.security, undefined);
    assert.equal(document.paths['/api/v1/auth/signin']?.post?.security, undefined);
    assert.ok(document.paths['/api/v1/auth/complete-account-setup']?.post);
    assert.ok(document.paths['/api/v1/auth/google']?.post);
    assert.ok(document.paths['/api/v1/auth/google/challenge']?.post);

    for (const path of ['signin', 'mfa/challenge', 'refresh', 'signout', 'setup', 'password-reset/request', 'password-reset/confirm']) {
      assert.ok(document.paths['/api/v1/admin/auth/' + path]?.post);
    }
    const rejected = await fetch(new URL('/api/v1/admin/admins', baseUrl));
    assert.equal(rejected.status, 401);

    for (const [method, path] of [
      ['POST', '/api/v1/admin/sponsorships'],
      ['PATCH', '/api/v1/admin/sponsorships/8d277284-81b9-4c2b-ae4e-d2fa0145763a/showcase'],
      ['GET', '/api/v1/opportunities/applications/me'],
    ]) {
      const response = await fetch(new URL(path, baseUrl), { method });
      assert.equal(response.status, 401);
    }

    // Every authenticated endpoint must declare bearer security in OpenAPI
    const protectedOps: Array<[string, string]> = [
      ['/api/v1/admin/auth/me', 'get'],
      ['/api/v1/admin/overview', 'get'],
      ['/api/v1/admin/audit-logs', 'get'],
      ['/api/v1/admin/categories', 'get'],
      ['/api/v1/admin/programs', 'get'],
      ['/api/v1/admin/programs/enrollment-requests', 'get'],
      ['/api/v1/admin/programs/cohorts/{cohortId}', 'patch'],
      ['/api/v1/admin/programs/cohorts/{cohortId}/seats', 'get'],
      ['/api/v1/employer/opportunities', 'get'],
      ['/api/v1/admin/programs/enrollment-requests/{id}', 'patch'],
      ['/api/v1/admin/programs/enrollment-requests/export/{cohortId}', 'get'],
      ['/api/v1/talent/courses/enrollment-requests/{id}/withdraw', 'patch'],
      ['/api/v1/passport/credentials/{id}/evidence', 'patch'],
      ['/api/v1/passport/credentials/{id}/visibility', 'patch'],
      ['/api/v1/talent/profile/me/entries', 'get'],
      ['/api/v1/talent/profile/me/entries', 'post'],
      ['/api/v1/talent/profile/me/entries/{id}', 'patch'],
      ['/api/v1/talent/profile/me/entries/{id}', 'delete'],
      ['/api/v1/users/me/notifications', 'get'],
      ['/api/v1/opportunities/applications/me/{id}/reply', 'patch'],
      ['/api/v1/opportunities/applications/me/{id}/withdraw', 'patch'],
      ['/api/v1/employer/opportunities/{id}/applicants/{applicationId}', 'patch'],
      ['/api/v1/employer/opportunities/{id}/reapplication', 'patch'],
      ['/api/v1/admin/opportunities/{id}/applicants/{applicationId}', 'patch'],
      ['/api/v1/admin/opportunities/{id}/reapplication', 'patch'],
      ['/api/v1/admin/programs/{id}/cohorts', 'post'],
      ['/api/v1/admin/passport/rpl-verifications/{credentialId}/evidence', 'get'],
      ['/api/v1/admin/opportunities', 'get'],
      ['/api/v1/admin/opportunities', 'post'],
      ['/api/v1/admin/opportunities/{id}/applicants', 'get'],
      ['/api/v1/admin/sponsorships', 'get'],
      ['/api/v1/admin/sponsorships', 'post'],
      ['/api/v1/admin/sponsorships/{id}/showcase', 'patch'],
      ['/api/v1/opportunities/applications/me', 'get'],
      ['/api/v1/admin/sponsorships/{id}/candidates', 'post'],
      ['/api/v1/admin/sponsorships/{id}/visibility', 'patch'],
      ['/api/v1/admin/admins', 'get'],
      ['/api/v1/admin/admins', 'post'],
      ['/api/v1/admin/admins/{id}', 'patch'],
      ['/api/v1/admin/admins/{id}/password-reset', 'post'],
      ['/api/v1/admin/admins/{id}/invitation/resend', 'post'],
      ['/api/v1/admin/admins/{id}/invitation', 'delete'],
      ['/api/v1/admin/users', 'get'],
      ['/api/v1/admin/users/{id}/password-reset', 'post'],
      ['/api/v1/auth/mfa/setup', 'post'],
      ['/api/v1/auth/mfa/verify', 'post'],
      ['/api/v1/users/me', 'get'],
      ['/api/v1/users/me', 'patch'],
      ['/api/v1/users/me/communication-preferences', 'get'],
      ['/api/v1/users/me/communication-preferences', 'patch'],
      ['/api/v1/organizations', 'get'],
      ['/api/v1/organizations', 'post'],
      ['/api/v1/organizations/{organizationId}', 'get'],
      ['/api/v1/organizations/{organizationId}', 'patch'],
      ['/api/v1/organizations/{organizationId}/members', 'get'],
      ['/api/v1/organizations/{organizationId}/members/invite', 'post'],
      ['/api/v1/organizations/{organizationId}/members/{userId}', 'delete'],
      ['/api/v1/organizations/{organizationId}/verification/submit', 'post'],
      ['/api/v1/admin/organizations/verifications', 'get'],
      ['/api/v1/admin/organizations/{organizationId}/verification/decide', 'patch'],
      ['/api/v1/talent/profile/me', 'get'],
      ['/api/v1/talent/profile/me', 'patch'],
      ['/api/v1/passport/skills', 'post'],
      ['/api/v1/passport/skills/{id}', 'delete'],
      ['/api/v1/passport/me', 'get'],
      ['/api/v1/passport/visibility', 'patch'],
      ['/api/v1/passport/credentials', 'post'],
      ['/api/v1/passport/credentials', 'get'],
      ['/api/v1/passport/credentials/{id}', 'delete'],
      ['/api/v1/admin/passport/rpl-verifications', 'get'],
      ['/api/v1/admin/passport/rpl-verifications/{credentialId}/decide', 'patch'],
      ['/api/v1/storage/presign-upload', 'post'],
      ['/api/v1/storage/signed-download', 'get'],
      ['/api/v1/admin/categories', 'post'],
      ['/api/v1/admin/categories/{id}', 'patch'],
      ['/api/v1/admin/programs', 'post'],
      ['/api/v1/talent/courses/me', 'get'],
      ['/api/v1/talent/courses/{cohortId}/enroll', 'post'],
      ['/api/v1/opportunities', 'post'],
      ['/api/v1/opportunities/{id}/apply', 'post'],
      ['/api/v1/employer/opportunities/{id}/applicants', 'get'],
      ['/api/v1/sponsorships', 'post'],
      ['/api/v1/sponsorships/me', 'get'],
      ['/api/v1/sponsorships/{id}/invoice', 'get'],
      ['/api/v1/admin/sponsorships/{id}/invoice', 'get'],
      ['/api/v1/sponsorships/{id}/impact-report', 'get'],
      ['/api/v1/sponsorships/{id}/candidates', 'get'],
      ['/api/v1/sponsorships/{id}/candidates', 'post'],
      ['/api/v1/sponsorships/{id}/candidates/{enrollmentId}', 'patch'],
      ['/api/v1/sponsorships/{id}/visibility', 'patch'],
      ['/api/v1/admin/sponsorships/{id}/confirm-payment', 'patch'],
      ['/api/v1/talent/sponsors/me', 'get'],
    ];
    for (const [path, method] of protectedOps) {
      assert.deepEqual(document.paths[path]?.[method]?.security, [{ bearer: [] }], `Missing bearer security on ${method.toUpperCase()} ${path}`);
    }

    assert.ok(document.paths['/api/v1/public/career-readiness-explorer']?.post);
    assert.ok(document.paths['/api/v1/taxonomy/domains']?.get);
    assert.ok(document.paths['/api/v1/taxonomy/skills']?.get);
    assert.ok(document.paths['/api/v1/passport/public/{handle}']?.get);
    assert.ok(document.paths['/api/v1/locations/states']?.get);
    assert.ok(document.paths['/api/v1/locations/states/{state}/lgas']?.get);
    assert.ok(document.paths['/api/v1/categories']?.get);
    assert.ok(document.paths['/api/v1/programs']?.get);
    assert.ok(document.paths['/api/v1/opportunities']?.get);
    assert.ok(document.paths['/api/v1/sponsorships/showcase']?.get);

    assert.equal(document.paths['/api/v1/auth/mfa/challenge']?.post?.summary, 'Complete sign-in using an emailed MFA code');
    assert.equal(document.paths['/api/v1/auth/forgot-password']?.post?.summary, 'Request a password reset email');
    assert.equal(document.paths['/api/v1/auth/reset-password']?.post?.summary, 'Set a new password using a one-time reset token');
    assert.equal(document.components.schemas.VerifyMfaDto.properties?.code?.pattern, '^\\d{6}$');
  } finally {
    await app.close();
  }
});
