import { hashPassword, humanCode } from '../lib/auth.js';
import { closeDb, getDb } from '../lib/db.js';

const password = 'E2ePassword123!';

const accounts = [
  {
    email: 'e2e-school-v2@example.com',
    mobile: '9000000001',
    name: 'E2E V2 School',
    onboardingVersion: 2,
  },
  {
    email: 'e2e-school-v1@example.com',
    mobile: '9000000002',
    name: 'E2E V1 School',
    onboardingVersion: 1,
  },
] as const;

async function main(): Promise<void> {
  const db = getDb();
  const passwordHash = await hashPassword(password);
  const now = new Date();

  await db.auth_rate_events.deleteMany({
    where: {
      OR: [
        { scope: 'auth.login.ip' },
        { scope: 'auth.login.email', key: { in: accounts.map((account) => account.email) } },
      ],
    },
  });

  for (const account of accounts) {
    const existingUser = await db.users.findFirst({ where: { email: account.email } });
    const user =
      existingUser === null
        ? await db.users.create({
            data: {
              email: account.email,
              mobile: account.mobile,
              role: 'school',
              password_hash: passwordHash,
              email_verified_at: now,
              whatsapp_verified: true,
              account_status: 'active',
              is_active: true,
            },
          })
        : await db.users.update({
            where: { id: existingUser.id },
            data: {
              mobile: account.mobile,
              role: 'school',
              password_hash: passwordHash,
              email_verified_at: now,
              whatsapp_verified: true,
              account_status: 'active',
              is_active: true,
              failed_login_attempts: 0,
              locked_until: null,
            },
          });

    const school = await db.schools.findUnique({ where: { user_id: user.id } });

    if (school === null) {
      await db.schools.create({
        data: {
          user_id: user.id,
          school_code: humanCode('SCH'),
          name: account.name,
          contact_person: 'E2E Admin',
          onboarding_version: account.onboardingVersion,
          profile_completed: false,
          approval_status: 'draft',
          verification_required: false,
          is_active: true,
        },
      });
      continue;
    }

    await db.schools.update({
      where: { id: school.id },
      data: {
        name: account.name,
        contact_person: 'E2E Admin',
        phone: null,
        email: null,
        address: null,
        pincode: null,
        district_id: null,
        school_type_id: null,
        board_id: null,
        school_type: null,
        board: null,
        website: null,
        established_year: null,
        profile_completed: false,
        approval_status: 'draft',
        onboarding_version: account.onboardingVersion,
        verification_required: false,
        submitted_at: null,
        rejection_reason: null,
        contact_phone_verified_at: null,
        contact_email_verified_at: null,
        is_active: true,
        blocked_at: null,
        block_reason: null,
        updated_at: now,
      },
    });
  }

  process.stdout.write('E2E school accounts ready.\n');
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'E2E seed failed.'}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
