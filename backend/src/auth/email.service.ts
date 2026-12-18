import { BRAND_NAME } from '../brand';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import nodemailer from 'nodemailer';
import { platformAdminInvitationEmail } from './admin-invitation-email';
import { readConfig } from '../config';

@Injectable()
export class AuthEmailService {
  private readonly logger = new Logger(AuthEmailService.name);

  async sendVerificationEmail(to: string, token: string): Promise<void> {
    const config = readConfig();
    const verificationUrl = new URL('/auth/verify-email', config.appOrigin);
    verificationUrl.searchParams.set('token', token);
    const link = verificationUrl.toString();
    await this.send(to, {
      subject: `Verify your ${BRAND_NAME} account`,
      textContent: `Verify your email address: ${link}`,
      htmlContent: `<p>Verify your email address to activate your ${BRAND_NAME} account.</p><p><a href="${link.replaceAll('&', '&amp;')}">Verify email</a></p>`,
    });
  }

  async sendMfaCode(to: string, code: string): Promise<void> {
    await this.send(to, {
      subject: `Your ${BRAND_NAME} verification code`,
      textContent: `Your verification code is ${code}. It expires in five minutes. Do not share this code with anyone.`,
      htmlContent: `<p>Your verification code is:</p><p style="font-size:24px;font-weight:bold;letter-spacing:4px">${code}</p><p>It expires in five minutes. Do not share this code with anyone.</p>`,
    });
  }

  async sendPasswordResetEmail(to: string, token: string): Promise<void> {
    const config = readConfig();
    const resetUrl = new URL('/auth/reset-password', config.appOrigin);
    resetUrl.searchParams.set('token', token);
    const link = resetUrl.toString();
    await this.send(to, {
      subject: `Reset your ${BRAND_NAME} password`,
      textContent: `Use this link to reset your password. It expires in one hour: ${link}`,
      htmlContent: `<p>Use this link to reset your password. It expires in one hour:</p><p><a href="${link.replaceAll('&', '&amp;')}">Reset password</a></p>`,
    });
  }

  async sendOrganizationInvitation(to: string, organizationName: string, token: string): Promise<void> {
    const config = readConfig();
    const invitationUrl = new URL('/organization/invitations/accept', config.appOrigin);
    invitationUrl.searchParams.set('token', token);
    const link = invitationUrl.toString();
    const safeOrganizationName = organizationName.replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[character] ?? character);
    await this.send(to, {
      subject: `Invitation to join ${organizationName} on ${BRAND_NAME}`,
      textContent: `You have been invited to join ${organizationName} on ${BRAND_NAME}. Sign in with this email address to accept: ${link}`,
      htmlContent: `<p>You have been invited to join ${safeOrganizationName} on ${BRAND_NAME}.</p><p><a href="${link.replaceAll('&', '&amp;')}">Sign in to accept the invitation</a></p>`,
    });
  }

  async sendPlatformAdminInvitation(to: string, token: string, firstName: string, role: 'DBI_ADMIN' | 'SUPER_ADMIN' | 'SPONSOR_REPORTER'): Promise<void> {
    const url = new URL('/platform-admin/setup', readConfig().appOrigin);
    url.hash = new URLSearchParams({ token }).toString();
    await this.send(to, platformAdminInvitationEmail(firstName, role, url.toString()));
  }

  async sendPlatformAdminLink(to: string, token: string, page: 'setup' | 'reset-password'): Promise<void> {
    const url = new URL('/platform-admin/' + page, readConfig().appOrigin);
    url.hash = new URLSearchParams({ token }).toString();
    const title = page === 'setup' ? 'Set up your DBI platform admin account' : 'Reset your DBI platform admin password';
    await this.send(to, {
      subject: title,
      textContent: title + ': ' + url.toString(),
      htmlContent: '<p><a href="' + url.toString() + '">' + title + '</a></p><p>This link expires in one hour.</p>',
    });
  }

  async sendCertificateIssuedEmail(to: string, recipientName: string, courseTitle: string): Promise<void> {
    const url = new URL('/talent/credentials', readConfig().appOrigin).toString();
    const escape = (v: string) =>
      v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
    await this.send(to, {
      subject: `Your Digital Bridge Institute certificate is ready`,
      textContent: `Hello ${recipientName},\n\nYour Digital Bridge Institute certificate for ${courseTitle} has been issued. View or print it anytime on ${BRAND_NAME}: ${url}`,
      htmlContent: `<p>Hello ${escape(recipientName)},</p><p>Your Digital Bridge Institute certificate for <strong>${escape(courseTitle)}</strong> has been issued.</p><p><a href="${url.replaceAll('&', '&amp;')}">View your certificate</a></p>`,
    });
  }

  private async send(to: string, content: { subject: string; textContent: string; htmlContent: string }): Promise<void> {
    const config = readConfig();
    const hasBrevo = Boolean(config.brevoApiKey && config.brevoFromEmail);

    if (hasBrevo) {
      let response: Response | null = null;
      try {
        response = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'api-key': config.brevoApiKey!,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            sender: { email: config.brevoFromEmail, name: config.brevoFromName },
            to: [{ email: to }],
            ...content,
          }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        if (!config.smtp) {
          throw new ServiceUnavailableException('Email delivery is temporarily unavailable');
        }
        this.logger.warn('Brevo delivery failed, trying SMTP fallback');
      }

      if (response) {
        if (response.ok) return;
        if (!config.smtp) {
          throw new ServiceUnavailableException(`Email delivery provider returned HTTP ${response.status}`);
        }
        this.logger.warn(`Brevo returned HTTP ${response.status}, trying SMTP fallback`);
      }
    }

    if (config.smtp) {
      const { from, ...connection } = config.smtp;
      const transport = nodemailer.createTransport({
        ...connection,
        requireTLS: !connection.secure,
        connectionTimeout: 5_000,
        greetingTimeout: 5_000,
        socketTimeout: 10_000,
      });
      try {
        await transport.sendMail({
          from,
          to,
          subject: content.subject,
          text: content.textContent,
          html: content.htmlContent,
        });
        return;
      } catch {
        this.logger.warn('SMTP delivery failed');
        throw new ServiceUnavailableException('Email delivery is temporarily unavailable');
      } finally {
        transport.close();
      }
    } else if (config.smtpEnabled && !hasBrevo) {
      this.logger.warn('SMTP is enabled but its configuration is incomplete or invalid');
    }

    throw new ServiceUnavailableException('Email delivery is not configured');
  }
}
