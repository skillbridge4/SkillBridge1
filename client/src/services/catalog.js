import { requireSupabase } from '../lib/supabase.js';

const CACHE_TTL_MS = 60_000;
const TABLES = new Set(['companies', 'internships', 'courses', 'videos']);
const cache = new Map();

function toColumnName(value) {
  return value.replace(/[A-Z]/g, character => `_${character.toLowerCase()}`);
}

function cacheKey(collectionName, filters, options) {
  return JSON.stringify([collectionName, filters, options]);
}

function applyFilters(query, filters) {
  for (const [field, condition] of Object.entries(filters)) {
    const column = toColumnName(field);
    if (condition && typeof condition === 'object' && 'op' in condition) {
      const { op, value } = condition;
      if (op === 'in') query = query.in(column, value);
      else if (op === 'contains') query = query.contains(column, value);
      else if (['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'is'].includes(op)) {
        query = query[op](column, value);
      } else {
        throw new TypeError(`Unsupported catalog filter operator: ${op}`);
      }
    } else {
      query = query.eq(column, condition);
    }
  }
  return query;
}

function toCatalogRecord(row) {
  if (!row) return null;
  return { ...(row.data && typeof row.data === 'object' ? row.data : {}), id: row.id };
}

export async function listCatalog(collectionName, {
  filters = {},
  pageSize = 50,
  cursor = null,
  sortBy = 'id',
  direction = 'asc'
} = {}) {
  if (!TABLES.has(collectionName)) throw new TypeError(`Unknown catalog table: ${collectionName}`);
  const limit = Math.min(Math.max(Number(pageSize) || 50, 1), 100);
  const normalizedDirection = direction === 'desc' ? 'desc' : 'asc';
  const options = { cursor: cursor?.[sortBy] ?? null, limit, sortBy, direction: normalizedDirection };
  const key = cacheKey(collectionName, filters, options);
  const cached = cache.get(key);
  if (cached && Date.now() - cached.createdAt < CACHE_TTL_MS) return cached.value;

  const column = toColumnName(sortBy);
  let query = requireSupabase().from(collectionName).select('id,data').order(column, {
    ascending: normalizedDirection === 'asc',
    nullsFirst: false
  });
  query = applyFilters(query, filters);
  if (options.cursor !== null) query = normalizedDirection === 'asc'
    ? query.gt(column, options.cursor)
    : query.lt(column, options.cursor);
  const { data, error } = await query.limit(limit);
  if (error) throw error;

  const items = (data || []).map(toCatalogRecord);
  const result = {
    items,
    cursor: items.length === limit ? items[items.length - 1] : null
  };
  cache.set(key, { value: result, createdAt: Date.now() });
  return result;
}

export async function getCatalogById(collectionName, id) {
  if (!TABLES.has(collectionName)) throw new TypeError(`Unknown catalog table: ${collectionName}`);
  const { data, error } = await requireSupabase().from(collectionName)
    .select('id,data')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return toCatalogRecord(data);
}

export function invalidateCatalogCache() {
  cache.clear();
}

export function createCatalogService(collectionName) {
  return {
    list: options => listCatalog(collectionName, options),
    getById: id => getCatalogById(collectionName, id),
    query: (filters, options = {}) => listCatalog(collectionName, { ...options, filters })
  };
}

export const companiesService = createCatalogService('companies');
export const internshipsService = createCatalogService('internships');
export const coursesService = createCatalogService('courses');
export const videosService = createCatalogService('videos');
