import { PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

/** Creates the first admin from SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD; running it again changes nothing. */
async function seedAdmin(): Promise<void> {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env before seeding');
  const rounds = Number(process.env.BCRYPT_ROUNDS ?? 12);
  await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name: 'Admin', role: 'ADMIN', password: await hash(password, rounds) },
  });
}

seedAdmin()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
