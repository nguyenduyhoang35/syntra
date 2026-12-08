import { PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

/** Creates the first user from SEED_USER_EMAIL and SEED_USER_PASSWORD; running it again changes nothing. */
async function seedUser(): Promise<void> {
  const email = process.env.SEED_USER_EMAIL;
  const password = process.env.SEED_USER_PASSWORD;
  if (!email || !password) throw new Error('Set SEED_USER_EMAIL and SEED_USER_PASSWORD in .env before seeding');
  await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name: 'Admin', password: await hash(password, 12) },
  });
}

seedUser()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
