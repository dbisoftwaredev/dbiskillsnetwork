import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { isUUID } from 'class-validator';
import { eq } from 'drizzle-orm';
import { DatabaseService } from '../database';
import { users } from '../schema';
import { readConfig } from '../config';

export interface AuthenticatedUser {
  sub: string;
  email: string;
  sessionVersion?: number;
  accountType: 'TALENT' | 'ORGANIZATION_REPRESENTATIVE';
}

export async function isCurrentPortalSession(database: DatabaseService, payload: AuthenticatedUser) {
  if (!isUUID(payload.sub) || !payload.email ||
      !['TALENT', 'ORGANIZATION_REPRESENTATIVE'].includes(payload.accountType)) return false;
  const [account] = await database.db.select({ suspendedAt: users.suspendedAt, sessionVersion: users.sessionVersion })
    .from(users).where(eq(users.id, payload.sub)).limit(1);
  return !!account && !account.suspendedAt && account.sessionVersion === (payload.sessionVersion ?? 0);
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly database: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const secret = readConfig().accessTokenSecret;
    if (!secret) throw new ServiceUnavailableException('Authentication is not configured');

    const request = context.switchToHttp().getRequest<{
      headers: { authorization?: string };
      user?: AuthenticatedUser;
    }>();
    const match = request.headers.authorization?.match(/^Bearer\s+([^\s]+)$/i);
    if (!match) throw new UnauthorizedException('Bearer access token is required');

    const payload = await this.jwt.verifyAsync<AuthenticatedUser>(match[1], { secret }).catch(() => {
      throw new UnauthorizedException('Access token is invalid or expired');
    });
    if (!(await isCurrentPortalSession(this.database, payload))) {
      throw new UnauthorizedException('Access token is invalid');
    }
    request.user = payload;
    return true;
  }
}
