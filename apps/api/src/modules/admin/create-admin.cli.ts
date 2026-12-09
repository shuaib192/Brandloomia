// Creates an admin from env vars: the bootstrap for the first admin (AUTH.md: admins are
// created only by another admin or by a script, never by public signup).
//   ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… pnpm --filter @brandloomia/api admin:create
// Remove ADMIN_PASSWORD from the environment afterwards.
import { disconnectPrisma } from '@brandloomia/db';
import { CreateAdminInput } from '@brandloomia/shared';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { createAdmin } from './service.js';

const parsed = CreateAdminInput.safeParse({
  email: process.env.ADMIN_EMAIL,
  name: process.env.ADMIN_NAME,
  password: process.env.ADMIN_PASSWORD,
});

if (!parsed.success) {
  process.stderr.write(`Set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD:\n${z.prettifyError(parsed.error)}\n`);
  process.exitCode = 1;
} else {
  try {
    const admin = await createAdmin(parsed.data, null);
    process.stdout.write(`Admin created: ${admin.email} (${admin.id})\n`);
  } catch (error) {
    const message = error instanceof AppError ? error.message : String(error);
    process.stderr.write(`Could not create admin: ${message}\n`);
    process.exitCode = 1;
  } finally {
    await disconnectPrisma();
  }
}
