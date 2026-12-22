import { hashPassword, humanCode } from '../lib/auth.js';
import { closeDb, getDb } from '../lib/db.js';

const password = 'E2ePassword123!';
const email = 'e2e-teacher@example.com';
const mobile = '9000000003';
const stateName = 'E2E State';
const launchedDistrictName = 'E2E Launched District';
const unlaunchedDistrictName = 'E2E Unlaunched District';
const launchedPincode = '110099';
const unlaunchedPincode = '110098';

async function main(): Promise<void> {
  const db = getDb();
  const passwordHash = await hashPassword(password);
  const now = new Date();

  await db.auth_rate_events.deleteMany({
    where: {
      OR: [
        { scope: 'auth.login.ip' },
        { scope: 'auth.login.email', key: email },
      ],
    },
  });

  const state = await db.states.upsert({
    where: { name: stateName },
    create: { name: stateName, is_active: true, display_order: 999 },
    update: { is_active: true },
  });

  const launchedDistrict = await db.districts.upsert({
    where: { state_id_name: { state_id: state.id, name: launchedDistrictName } },
    create: {
      state_id: state.id,
      name: launchedDistrictName,
      is_active: true,
      is_launched: true,
      display_order: 1,
    },
    update: { is_active: true, is_launched: true },
  });

  const unlaunchedDistrict = await db.districts.upsert({
    where: { state_id_name: { state_id: state.id, name: unlaunchedDistrictName } },
    create: {
      state_id: state.id,
      name: unlaunchedDistrictName,
      is_active: true,
      is_launched: false,
      display_order: 2,
    },
    update: { is_active: true, is_launched: false },
  });

  for (const pin of [
    {
      pincode: launchedPincode,
      district_id: launchedDistrict.id,
      locality: 'E2E Launched Locality',
    },
    {
      pincode: unlaunchedPincode,
      district_id: unlaunchedDistrict.id,
      locality: 'E2E Unlaunched Locality',
    },
  ]) {
    await db.pincodes.upsert({
      where: { pincode: pin.pincode },
      create: {
        pincode: pin.pincode,
        district_id: pin.district_id,
        state_id: state.id,
        locality: pin.locality,
        is_active: true,
        source: 'e2e',
      },
      update: {
        district_id: pin.district_id,
        state_id: state.id,
        locality: pin.locality,
        is_active: true,
        source: 'e2e',
        updated_at: now,
      },
    });
  }

  const existingUser = await db.users.findFirst({ where: { email } });
  const user =
    existingUser === null
      ? await db.users.create({
          data: {
            email,
            mobile,
            role: 'teacher',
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
            mobile,
            role: 'teacher',
            password_hash: passwordHash,
            email_verified_at: now,
            whatsapp_verified: true,
            account_status: 'active',
            is_active: true,
            failed_login_attempts: 0,
            locked_until: null,
          },
        });

  const existingTeacher = await db.teachers.findUnique({ where: { user_id: user.id } });
  const teacher =
    existingTeacher === null
      ? await db.teachers.create({
          data: {
            user_id: user.id,
            teacher_code: humanCode('TCH'),
            full_name: 'E2E Teacher',
            current_step: 5,
            approval_status: 'draft',
            account_status: 'active',
            profile_completed: false,
            is_deleted: false,
          },
        })
      : await db.teachers.update({
          where: { id: existingTeacher.id },
          data: {
            full_name: 'E2E Teacher',
            current_step: 5,
            approval_status: 'draft',
            account_status: 'active',
            profile_completed: false,
            submitted_for_review_at: null,
            rejection_reason: null,
            is_deleted: false,
            address: null,
            home_pincode: null,
            updated_at: now,
          },
        });

  await db.teacher_districts.deleteMany({ where: { teacher_id: teacher.id } });

  process.stdout.write('E2E teacher account ready.\n');
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'E2E seed failed.'}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
