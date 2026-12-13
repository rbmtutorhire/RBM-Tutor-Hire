import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

import { getDb, closeDb } from '../lib/db.js';

/**
 * Bulk import India PIN codes into pincodes table.
 * Expected CSV columns (header row): pincode, district_name, state_name, locality_name
 * - pincode: 6 digits
 * - district_name/state_name: matched to existing districts/states by case-insensitive name
 * - locality_name: optional (office name/area)
 *
 * Usage:
 *   pnpm --filter api exec tsx src/scripts/import-pincodes.ts --file ./pincodes.csv --source data.gov.in
 *
 * Safe to rerun (upserts by pincode). Does not delete rows.
 */
function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function norm(v: string): string {
  return v.trim().toLowerCase().replace(/\s+/g, ' ');
}

async function main() {
  const file = arg('file');
  const source = arg('source') ?? 'bulk_import';
  if (!file) throw new Error('Missing --file <path.csv>');

  const db = getDb();
  const [states, districts] = await Promise.all([
    db.states.findMany({ select: { id: true, name: true } }),
    db.districts.findMany({ select: { id: true, name: true, state_id: true } }),
  ]);
  const stateByName = new Map(states.map((s) => [norm(s.name), s]));
  const districtByKey = new Map(districts.map((d) => [`${d.state_id}::${norm(d.name)}`, d]));

  const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  let header: string[] | null = null;
  let ok = 0;
  let skip = 0;
  let bad = 0;
  const batch: {
    pincode: string;
    district_id: string;
    state_id: string;
    locality: string | null;
    is_active: true;
    source: string;
  }[] = [];
  const flush = async () => {
    if (batch.length === 0) return;
    const chunk = batch.splice(0, batch.length);
    await db.$transaction(
      chunk.map((row) =>
        db.pincodes.upsert({
          where: { pincode: row.pincode },
          create: row,
          update: {
            district_id: row.district_id,
            state_id: row.state_id,
            locality: row.locality,
            is_active: true,
            source,
          },
        }),
      ),
    );
    ok += chunk.length;
    console.log(`imported ${ok}...`);
  };

  for await (const line of rl) {
    if (!line.trim()) continue;
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (!header) {
      header = cols.map(norm);
      continue;
    }
    const row: Record<string, string> = {};
    header.forEach((h, i) => {
      row[h] = cols[i] ?? '';
    });
    const pincode = (row.pincode ?? '').replace(/\D/g, '');
    const stateName = norm(row.state_name ?? row.statename ?? '');
    const districtName = norm(row.district_name ?? row.districtname ?? row.district ?? '');
    const locality = (row.locality_name ?? row.officename ?? row.office_name ?? '').trim() || null;
    if (!/^\d{6}$/.test(pincode) || !stateName || !districtName) {
      bad++;
      continue;
    }
    const state = stateByName.get(stateName) as { id: string } | undefined;
    if (!state) {
      skip++;
      continue;
    }
    const district = districtByKey.get(`${state.id}::${districtName}`) as
      { id: string } | undefined;
    if (!district) {
      skip++;
      continue;
    }
    batch.push({
      pincode,
      district_id: district.id,
      state_id: state.id,
      locality,
      is_active: true,
      source,
    });
    if (batch.length >= 500) await flush();
  }
  await flush();
  console.log(JSON.stringify({ ok, skip, bad }));
  await closeDb();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
