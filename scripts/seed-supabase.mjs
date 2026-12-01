import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: resolve(root, 'server/.env') });

const collectionNames = ['companies', 'internships', 'courses', 'videos', 'paths'];
const requestedCollection = process.argv.slice(2).find(argument => argument.startsWith('--collection='))?.split('=')[1];
const dryRun = process.argv.includes('--dry-run');
const pruneArchived = process.argv.includes('--prune-archived');
if (requestedCollection && !collectionNames.includes(requestedCollection)) {
  throw new Error(`Unknown collection "${requestedCollection}". Choose ${collectionNames.join(', ')}.`);
}
if (pruneArchived && requestedCollection && !['companies', 'internships'].includes(requestedCollection)) {
  throw new Error('--prune-archived can only be used while seeding companies or internships.');
}

async function readRecords(name) {
  const contents = await readFile(resolve(root, 'data/seed', `${name}.json`), 'utf8');
  const records = JSON.parse(contents);
  if (!Array.isArray(records)) throw new TypeError(`data/seed/${name}.json must contain a JSON array.`);
  for (const record of records) {
    if (!record || typeof record.id !== 'string' || !record.id.trim()) {
      throw new TypeError(`data/seed/${name}.json contains a record without a stable string id.`);
    }
  }
  return records;
}

function mapRecord(name, record) {
  if (name === 'companies') {
    return {
      id: record.id,
      name: record.name,
      sector: record.sector ?? null,
      type: record.type ?? null,
      city: record.city ?? null,
      state: record.state ?? null,
      country: record.country ?? null,
      hq_city: record.hqCity ?? null,
      hq_state: record.hqState ?? null,
      ownership: record.ownership ?? null,
      group_name: record.groupName ?? null,
      is_indian_company: record.isIndianCompany === true,
      needs_review: record.needsReview === true,
      website: record.website ?? null,
      careers_url: record.careersUrl ?? null,
      logo: record.logo ?? null,
      verified: record.verified === true,
      source_url: record.sourceUrl ?? null,
      last_verified: record.lastVerified ?? null,
      is_demo: record.isDemo === true,
      data: record
    };
  }
  if (name === 'internships') {
    return {
      id: record.id,
      title: record.title,
      company_id: record.companyId ?? null,
      company_name: record.companyName || '',
      degree: record.degree || [],
      branches: record.branches || [],
      specializations: record.specializations || [],
      year_of_study: record.yearOfStudy || [],
      program_type: record.programType ?? null,
      duration_text: record.durationText ?? null,
      is_indian_company: record.isIndianCompany === true,
      field: record.field ?? null,
      skills: record.skills || [],
      city: record.city ?? null,
      state: record.state ?? null,
      mode: record.mode ?? null,
      duration_months: record.durationMonths ?? null,
      stipend_min: record.stipendMin ?? null,
      stipend_max: record.stipendMax ?? null,
      is_paid: record.isPaid ?? null,
      eligibility: record.eligibility ?? null,
      company_type: record.companyType ?? null,
      apply_url: record.applyUrl ?? null,
      source_url: record.sourceUrl ?? record.source ?? null,
      verified: record.verified === true,
      last_verified: record.lastVerified ?? null,
      deadline: record.deadline ?? null,
      description: record.description ?? null,
      search_tokens: record.searchTokens || [],
      is_demo: record.isDemo === true,
      data: record
    };
  }
  if (name === 'courses') {
    return {
      id: record.id,
      title: record.name || record.title || record.id,
      provider: record.provider ?? null,
      category: record.category ?? null,
      verified: record.verified === true,
      source_url: record.sourceUrl ?? record.url ?? null,
      is_demo: record.isDemo === true,
      data: record
    };
  }
  if (name === 'videos') {
    return {
      id: record.id,
      title: record.title || record.name || record.id,
      category: record.category ?? null,
      verified: record.verified === true,
      source_url: record.sourceUrl ?? record.url ?? null,
      is_demo: record.isDemo === true,
      data: record
    };
  }
  const { quiz, ...publicPath } = record;
  return {
    id: record.id,
    title: record.title,
    field: record.field ?? null,
    level: record.level ?? null,
    estimated_hours: record.estimatedHours,
    pass_mark: record.passMark,
    required_items: record.requiredItems || [],
    data: publicPath
  };
}

async function upsertBatches(client, table, records, conflictTarget = 'id') {
  for (let offset = 0; offset < records.length; offset += 100) {
    const batch = records.slice(offset, offset + 100);
    const { error } = await client.from(table).upsert(batch, { onConflict: conflictTarget });
    if (error) throw new Error(`Seeding ${table} failed: ${error.message}`);
  }
}

async function seedPaths(client, paths) {
  await upsertBatches(client, 'learning_paths', paths.map(path => mapRecord('paths', path)));
  const pathItems = paths.flatMap(path => path.items.map((item, position) => ({
    path_id: path.id,
    item_id: item.id,
    item_type: item.type,
    required: item.required === true,
    position
  })));
  const quizzes = paths.map(path => ({
    path_id: path.id,
    questions: path.quiz.questions,
    updated_at: new Date().toISOString()
  }));
  await upsertBatches(client, 'path_items', pathItems, 'path_id,item_id');
  await upsertBatches(client, 'quizzes', quizzes, 'path_id');
  return {
    learning_paths: paths.length,
    path_items: pathItems.length,
    quizzes: quizzes.length
  };
}

const selected = requestedCollection === 'internships'
  ? ['companies', 'internships']
  : requestedCollection ? [requestedCollection] : collectionNames;
const source = new Map();
for (const name of selected) source.set(name, await readRecords(name));

if (dryRun) {
  const counts = Object.fromEntries([...source].map(([name, records]) => [name, records.length]));
  if (pruneArchived) {
    const archive = JSON.parse(await readFile(
      resolve(root, 'data/archive/catalog-cleanup-2026-12-01.json'), 'utf8'
    ));
    counts.archivedInternshipsToPrune = archive.internships.length;
    counts.archivedCompaniesToPrune = archive.companies.length;
  }
  if (source.has('paths')) {
    counts.path_items = source.get('paths').reduce((total, path) => total + path.items.length, 0);
    counts.quizzes = source.get('paths').length;
  }
  console.log(JSON.stringify({ dryRun: true, sourceCounts: counts }, null, 2));
  process.exit(0);
}

const missing = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']
  .filter(name => !process.env[name]?.trim());
if (missing.length) {
  throw new Error(`Seeding requires ${missing.join(' and ')} in server/.env. Do not use the service-role key in the client.`);
}

const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false }
});
const sourceCounts = {};
const databaseCounts = {};
for (const name of selected) {
  const records = source.get(name);
  if (name === 'paths') {
    const counts = await seedPaths(client, records);
    Object.assign(sourceCounts, counts);
  } else {
    sourceCounts[name] = records.length;
    await upsertBatches(client, name, records.map(record => mapRecord(name, record)));
  }
}

if (pruneArchived) {
  const archive = JSON.parse(await readFile(
    resolve(root, 'data/archive/catalog-cleanup-2026-12-01.json'), 'utf8'
  ));
  for (const [table, records] of [
    ['internships', archive.internships],
    ['companies', archive.companies]
  ]) {
    const ids = records.map(record => record.id);
    for (let offset = 0; offset < ids.length; offset += 100) {
      const { error } = await client.from(table).delete().in('id', ids.slice(offset, offset + 100));
      if (error) throw new Error(`Pruning archived ${table} failed: ${error.message}`);
    }
  }
}

for (const table of Object.keys(sourceCounts)) {
  const countColumn = ['path_items', 'quizzes'].includes(table) ? 'path_id' : 'id';
  const { count, error } = await client.from(table).select(countColumn, { count: 'exact', head: true });
  if (error) throw new Error(`Could not verify the ${table} row count: ${error.message}`);
  databaseCounts[table] = count;
}

const matchesSource = Object.fromEntries(Object.entries(sourceCounts)
  .map(([table, count]) => [table, databaseCounts[table] === count]));
console.log(JSON.stringify({ dryRun: false, sourceCounts, databaseCounts, matchesSource }, null, 2));
