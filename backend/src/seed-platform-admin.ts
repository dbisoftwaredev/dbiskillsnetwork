import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { argon2id, hash } from 'argon2';
import { DatabaseService } from './database';
import { platformAdmins } from './schema';

const bootstrapEmail = 'jedhppc@gmail.com';

async function main() {
  const configuredPassword = process.env.ADMIN_SEED_PASSWORD;
  if (configuredPassword !== undefined && configuredPassword.length < 16) {
    throw new Error('ADMIN_SEED_PASSWORD must be at least 16 characters.');
  }
  if (configuredPassword === undefined && (!process.stdin.isTTY || !process.stdout.isTTY || process.env.CI)) {
    throw new Error('Run admin:seed from a private interactive terminal to receive the generated password.');
  }

  const password = configuredPassword ?? randomBytes(32).toString('base64url');
  const database = new DatabaseService();
  try {
    const [created] = await database.db.insert(platformAdmins).values({
      email: bootstrapEmail,
      firstName: 'Jed',
      lastName: 'Ogwumike',
      role: 'SUPER_ADMIN',
      passwordHash: await hash(password, { type: argon2id }),
    }).onConflictDoNothing().returning({ id: platformAdmins.id });

    if (!created) {
      console.log('The bootstrap admin already exists. Its account and password were preserved.');
      return;
    }

    console.log('Created platform super admin ' + bootstrapEmail);
    if (configuredPassword === undefined) console.log('Initial password: ' + password);
  } finally {
    await database.onModuleDestroy();
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error && /^(ADMIN_SEED_PASSWORD|Run admin:seed)/.test(error.message)
    ? error.message
    : 'Unable to seed the platform admin. Verify the database configuration and apply the migration.';
  console.error(message);
  process.exitCode = 1;
});
