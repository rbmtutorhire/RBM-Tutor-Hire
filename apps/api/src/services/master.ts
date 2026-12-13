import type {
  AdminMasterClassSubject,
  AdminMasterClassSubjectGroupPageResponse,
  AdminMasterClassSubjectPageResponse,
  AdminMasterClassSubjectQuery,
  AdminMasterItem,
  AdminMasterListQuery,
  AdminMasterListResponse,
  AdminMasterPageResponse,
  AdminMasterType,
  AdminMasterWriteRequest,
} from '@rbm/contracts';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';

const masterOrder = [{ display_order: 'asc' as const }, { name: 'asc' as const }];
const masterOrderWithId = [...masterOrder, { id: 'asc' as const }];

function toItem(row: {
  id: string;
  name: string;
  is_active: boolean;
  display_order: number;
  state_id?: string;
  category?: string;
  is_launched?: boolean;
}): AdminMasterItem {
  return {
    id: row.id,
    name: row.name,
    is_active: row.is_active,
    display_order: row.display_order,
    ...(row.state_id === undefined ? {} : { state_id: row.state_id }),
    ...(row.category === undefined ? {} : { category: row.category }),
    ...(row.is_launched === undefined ? {} : { is_launched: row.is_launched }),
  };
}

function pageMeta(page: number, pageSize: number, total: number) {
  return {
    page,
    page_size: pageSize,
    total,
    has_next: page * pageSize < total,
    has_previous: page > 1,
  };
}

function listWhere(query: AdminMasterListQuery) {
  return {
    ...(query.q === undefined || query.q.length === 0
      ? {}
      : { name: { contains: query.q, mode: 'insensitive' as const } }),
    ...(query.status === 'all' ? {} : { is_active: query.status === 'active' }),
  };
}

async function listFacets(type: AdminMasterType) {
  if (type === 'district') {
    const states = await getDb().states.findMany({ orderBy: masterOrder });

    return { states: states.map(toItem) };
  }

  if (type === 'qualification') {
    const rows = await getDb().qualifications.findMany({
      distinct: ['category'],
      select: { category: true },
      orderBy: { category: 'asc' },
    });

    return { categories: rows.map((row) => row.category) };
  }

  return undefined;
}

export async function listAdminMasterPage(
  type: AdminMasterType,
  query: AdminMasterListQuery,
): Promise<AdminMasterPageResponse> {
  const db = getDb();
  const skip = (query.page - 1) * query.page_size;
  const take = query.page_size;
  const baseWhere = listWhere(query);

  if (type === 'district') {
    const where = {
      ...baseWhere,
      ...(query.state_id === undefined ? {} : { state_id: query.state_id }),
    };
    const [total, rows] = await Promise.all([
      db.districts.count({ where }),
      db.districts.findMany({ where, orderBy: masterOrderWithId, skip, take }),
    ]);

    return {
      items: rows.map(toItem),
      ...pageMeta(query.page, query.page_size, total),
      facets: (await listFacets(type)) ?? {},
    };
  }

  if (type === 'qualification') {
    const where = {
      ...baseWhere,
      ...(query.category === undefined
        ? {}
        : { category: { equals: query.category, mode: 'insensitive' as const } }),
    };
    const [total, rows] = await Promise.all([
      db.qualifications.count({ where }),
      db.qualifications.findMany({ where, orderBy: masterOrderWithId, skip, take }),
    ]);

    return {
      items: rows.map(toItem),
      ...pageMeta(query.page, query.page_size, total),
      facets: (await listFacets(type)) ?? {},
    };
  }

  if (type === 'board') {
    const [total, rows] = await Promise.all([
      db.boards.count({ where: baseWhere }),
      db.boards.findMany({ where: baseWhere, orderBy: masterOrderWithId, skip, take }),
    ]);

    return { items: rows.map(toItem), ...pageMeta(query.page, query.page_size, total) };
  }

  if (type === 'school_type') {
    const [total, rows] = await Promise.all([
      db.school_types.count({ where: baseWhere }),
      db.school_types.findMany({ where: baseWhere, orderBy: masterOrderWithId, skip, take }),
    ]);

    return { items: rows.map(toItem), ...pageMeta(query.page, query.page_size, total) };
  }

  if (type === 'state') {
    const [total, rows] = await Promise.all([
      db.states.count({ where: baseWhere }),
      db.states.findMany({ where: baseWhere, orderBy: masterOrderWithId, skip, take }),
    ]);

    return { items: rows.map(toItem), ...pageMeta(query.page, query.page_size, total) };
  }

  if (type === 'subject') {
    const [total, rows] = await Promise.all([
      db.subjects.count({ where: baseWhere }),
      db.subjects.findMany({ where: baseWhere, orderBy: masterOrderWithId, skip, take }),
    ]);

    return { items: rows.map(toItem), ...pageMeta(query.page, query.page_size, total) };
  }

  const [total, rows] = await Promise.all([
    db.classes.count({ where: baseWhere }),
    db.classes.findMany({ where: baseWhere, orderBy: masterOrderWithId, skip, take }),
  ]);

  return { items: rows.map(toItem), ...pageMeta(query.page, query.page_size, total) };
}

export async function listAdminClassSubjectsPage(
  query: AdminMasterClassSubjectQuery,
): Promise<AdminMasterClassSubjectPageResponse> {
  const db = getDb();
  const where = {
    ...(query.class_id === undefined ? {} : { class_id: query.class_id }),
    ...(query.subject_id === undefined ? {} : { subject_id: query.subject_id }),
  };
  const skip = (query.page - 1) * query.page_size;
  const take = query.page_size;
  const [total, items] = await Promise.all([
    db.class_subjects.count({ where }),
    db.class_subjects.findMany({
      where,
      select: { class_id: true, subject_id: true },
      orderBy: [{ class_id: 'asc' }, { subject_id: 'asc' }],
      skip,
      take,
    }),
  ]);

  return { items, ...pageMeta(query.page, query.page_size, total) };
}

export async function listAdminClassSubjectGroupsPage(
  query: AdminMasterClassSubjectQuery,
): Promise<AdminMasterClassSubjectGroupPageResponse> {
  const db = getDb();
  const where = {
    ...(query.class_id === undefined ? {} : { id: query.class_id }),
    class_subjects: {
      some: query.subject_id === undefined ? {} : { subject_id: query.subject_id },
    },
  };
  const skip = (query.page - 1) * query.page_size;
  const take = query.page_size;
  const [total, rows] = await Promise.all([
    db.classes.count({ where }),
    db.classes.findMany({
      where,
      orderBy: masterOrderWithId,
      skip,
      take,
      include: {
        class_subjects: {
          where: query.subject_id === undefined ? {} : { subject_id: query.subject_id },
          include: { subjects: true },
        },
      },
    }),
  ]);

  return {
    classes: rows.map((row) => ({
      ...toItem(row),
      subjects: row.class_subjects
        .map((mapping) => toItem(mapping.subjects))
        .sort(
          (left, right) =>
            left.display_order - right.display_order ||
            left.name.localeCompare(right.name) ||
            left.id.localeCompare(right.id),
        ),
    })),
    ...pageMeta(query.page, query.page_size, total),
  };
}

export async function listAdminMaster(): Promise<AdminMasterListResponse> {
  const db = getDb();
  const [boards, schoolTypes, states, districts, subjects, classes, qualifications, mappings] =
    await Promise.all([
      db.boards.findMany({ orderBy: masterOrder }),
      db.school_types.findMany({ orderBy: masterOrder }),
      db.states.findMany({ orderBy: masterOrder }),
      db.districts.findMany({ orderBy: masterOrder }),
      db.subjects.findMany({ orderBy: masterOrder }),
      db.classes.findMany({ orderBy: masterOrder }),
      db.qualifications.findMany({ orderBy: masterOrder }),
      db.class_subjects.findMany({ orderBy: [{ class_id: 'asc' }, { subject_id: 'asc' }] }),
    ]);

  return {
    boards: boards.map(toItem),
    school_types: schoolTypes.map(toItem),
    states: states.map(toItem),
    districts: districts.map(toItem),
    subjects: subjects.map(toItem),
    classes: classes.map(toItem),
    qualifications: qualifications.map(toItem),
    class_subjects: mappings,
  };
}

function requiredName(input: AdminMasterWriteRequest): string {
  if (input.name === undefined || input.name.trim().length === 0) {
    throw ApiError.validation([{ field: 'name', issue: 'is required' }]);
  }

  return input.name.trim();
}

function duplicateNameError(name: string): ApiError {
  return new ApiError('ALREADY_EXISTS', `"${name}" already exists in this list.`);
}

async function assertUniqueName(
  type: AdminMasterType,
  name: string,
  excludeId?: string,
): Promise<void> {
  const db = getDb();
  const where = {
    name: { equals: name, mode: 'insensitive' as const },
    ...(excludeId === undefined ? {} : { id: { not: excludeId } }),
  };

  const existing =
    type === 'board'
      ? await db.boards.findFirst({ where, select: { id: true } })
      : type === 'school_type'
        ? await db.school_types.findFirst({ where, select: { id: true } })
        : type === 'state'
          ? await db.states.findFirst({ where, select: { id: true } })
          : type === 'district'
            ? await db.districts.findFirst({ where, select: { id: true } })
            : type === 'subject'
              ? await db.subjects.findFirst({ where, select: { id: true } })
              : type === 'class'
                ? await db.classes.findFirst({ where, select: { id: true } })
                : await db.qualifications.findFirst({ where, select: { id: true } });

  if (existing !== null) {
    throw duplicateNameError(name);
  }
}

async function assertDistrictParent(stateId: string): Promise<void> {
  const state = await getDb().states.findUnique({ where: { id: stateId }, select: { id: true } });

  if (state === null) {
    throw ApiError.notFound('State not found.');
  }
}

function createBase(input: AdminMasterWriteRequest) {
  return {
    is_active: input.is_active ?? true,
    display_order: input.display_order ?? 0,
  };
}

export async function createAdminMaster(
  type: AdminMasterType,
  input: AdminMasterWriteRequest,
): Promise<AdminMasterItem> {
  const name = requiredName(input);
  await assertUniqueName(type, name);
  const db = getDb();

  if (type === 'board') {
    return toItem(await db.boards.create({ data: { name, ...createBase(input) } }));
  }

  if (type === 'school_type') {
    return toItem(await db.school_types.create({ data: { name, ...createBase(input) } }));
  }

  if (type === 'state') {
    return toItem(await db.states.create({ data: { name, ...createBase(input) } }));
  }

  if (type === 'subject') {
    return toItem(await db.subjects.create({ data: { name, ...createBase(input) } }));
  }

  if (type === 'class') {
    return toItem(await db.classes.create({ data: { name, ...createBase(input) } }));
  }

  if (type === 'qualification') {
    if (input.category === undefined || input.category.trim().length === 0) {
      throw ApiError.validation([{ field: 'category', issue: 'is required' }]);
    }

    return toItem(
      await db.qualifications.create({
        data: { name, category: input.category.trim(), ...createBase(input) },
      }),
    );
  }

  if (input.state_id === undefined) {
    throw ApiError.validation([{ field: 'state_id', issue: 'is required' }]);
  }

  await assertDistrictParent(input.state_id);

  return toItem(
    await db.districts.create({
      data: { name, state_id: input.state_id, is_launched: input.is_launched ?? false, ...createBase(input) },
    }),
  );
}

export async function updateAdminMaster(
  type: AdminMasterType,
  id: string,
  input: AdminMasterWriteRequest,
): Promise<AdminMasterItem> {
  const db = getDb();
  const existing =
    type === 'board'
      ? await db.boards.findUnique({ where: { id } })
      : type === 'school_type'
        ? await db.school_types.findUnique({ where: { id } })
        : type === 'state'
          ? await db.states.findUnique({ where: { id } })
          : type === 'district'
            ? await db.districts.findUnique({ where: { id } })
            : type === 'subject'
              ? await db.subjects.findUnique({ where: { id } })
              : type === 'class'
                ? await db.classes.findUnique({ where: { id } })
                : await db.qualifications.findUnique({ where: { id } });

  if (existing === null) {
    throw ApiError.notFound('Master data item not found.');
  }

  const name = input.name?.trim();
  if (name !== undefined && name.length > 0 && name !== existing.name) {
    await assertUniqueName(type, name, id);
  }

  const data = {
    ...(name === undefined || name.length === 0 ? {} : { name }),
    ...(input.is_active === undefined ? {} : { is_active: input.is_active }),
    ...(input.display_order === undefined ? {} : { display_order: input.display_order }),
  };

  if (type === 'board') {
    return db.$transaction(async (tx) => {
      const row = await tx.boards.update({ where: { id }, data });
      if (name !== undefined && name.length > 0) {
        await tx.schools.updateMany({ where: { board_id: id }, data: { board: row.name } });
      }
      return toItem(row);
    });
  }

  if (type === 'school_type') {
    return db.$transaction(async (tx) => {
      const row = await tx.school_types.update({ where: { id }, data });
      if (name !== undefined && name.length > 0) {
        await tx.schools.updateMany({
          where: { school_type_id: id },
          data: { school_type: row.name },
        });
      }
      return toItem(row);
    });
  }

  if (type === 'state') {
    return toItem(await db.states.update({ where: { id }, data }));
  }

  if (type === 'subject') {
    return toItem(await db.subjects.update({ where: { id }, data }));
  }

  if (type === 'class') {
    return toItem(await db.classes.update({ where: { id }, data }));
  }

  if (type === 'qualification') {
    const category = input.category?.trim();
    return toItem(
      await db.qualifications.update({
        where: { id },
        data: {
          ...data,
          ...(category === undefined || category.length === 0 ? {} : { category }),
        },
      }),
    );
  }

  if (input.state_id !== undefined) {
    await assertDistrictParent(input.state_id);
  }

  return toItem(
    await db.districts.update({
      where: { id },
      data: {
        ...data,
        ...(input.state_id === undefined ? {} : { state_id: input.state_id }),
        ...(input.is_launched === undefined ? {} : { is_launched: input.is_launched }),
      },
    }),
  );
}

export async function addAdminClassSubject(input: {
  class_id: string;
  subject_id: string;
}): Promise<AdminMasterClassSubject> {
  const db = getDb();
  const [classRow, subjectRow] = await Promise.all([
    db.classes.findUnique({ where: { id: input.class_id }, select: { id: true } }),
    db.subjects.findUnique({ where: { id: input.subject_id }, select: { id: true } }),
  ]);

  if (classRow === null) {
    throw new ApiError('CLASS_NOT_FOUND', 'Class not found.');
  }

  if (subjectRow === null) {
    throw new ApiError('SUBJECT_NOT_FOUND', 'Subject not found.');
  }

  const existing = await db.class_subjects.findUnique({
    where: { class_id_subject_id: input },
  });

  if (existing !== null) {
    throw new ApiError('CLASS_SUBJECT_EXISTS', 'This class-subject mapping already exists.');
  }

  return db.class_subjects.create({ data: input });
}

export async function removeAdminClassSubject(classId: string, subjectId: string): Promise<void> {
  const result = await getDb().class_subjects.deleteMany({
    where: { class_id: classId, subject_id: subjectId },
  });

  if (result.count === 0) {
    throw ApiError.notFound('Class-subject mapping not found.');
  }
}
