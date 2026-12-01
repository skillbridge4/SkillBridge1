import {
  CITIES_BY_STATE,
  COMPANY_OWNERSHIPS,
  COMPANY_TYPES,
  DEGREES,
  DURATIONS,
  ENGINEERING_BRANCHES,
  FIELDS,
  INDIAN_STATES,
  MBA_SPECIALIZATIONS,
  MODES,
  PROGRAM_TYPES,
  STUDY_YEARS
} from '../constants.js';
import { requireSupabase } from '../lib/supabase.js';
import { invalidateCatalogCache } from './catalog.js';

function ensureRequired(record, keys) {
  return keys.filter(key => !(key in record)).map(key => `Missing ${key}`);
}

function isUrl(value) {
  if (value == null) return true;
  try {
    return ['https:', 'http:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export function validateCompany(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return ['record must be a JSON object'];
  const errors = ensureRequired(record, [
    'id', 'name', 'sector', 'type', 'city', 'state', 'website',
    'careersUrl', 'logo', 'verified', 'lastVerified', 'country', 'hqCity',
    'hqState', 'ownership', 'groupName', 'isIndianCompany', 'needsReview'
  ]);
  if (typeof record.id !== 'string' || !record.id.trim()) errors.push('id must be a non-empty string');
  if (typeof record.name !== 'string' || !record.name.trim()) errors.push('name must be a non-empty string');
  if (!COMPANY_TYPES.includes(record.type)) errors.push('type is not a supported company type');
  if (record.ownership != null && !COMPANY_OWNERSHIPS.includes(record.ownership)) errors.push('ownership is not supported');
  if (record.country != null && record.country !== 'India') errors.push('country must be India or null');
  if (typeof record.isIndianCompany !== 'boolean') errors.push('isIndianCompany must be boolean');
  if (typeof record.needsReview !== 'boolean') errors.push('needsReview must be boolean');
  if (record.needsReview === true && record.isIndianCompany === true) errors.push('needsReview records cannot be marked as confirmed Indian companies');
  if (record.state != null && !INDIAN_STATES.includes(record.state)) errors.push('state is not in the supported state list');
  if (record.city != null && (!record.state || !CITIES_BY_STATE[record.state]?.includes(record.city))) {
    errors.push('city is not listed for the selected state');
  }
  if (!isUrl(record.website) || !isUrl(record.careersUrl) || !isUrl(record.logo) || !isUrl(record.sourceUrl)) {
    errors.push('website, careersUrl, logo, and sourceUrl must be valid HTTP(S) URLs or null');
  }
  if (typeof record.verified !== 'boolean') errors.push('verified must be boolean');
  if (record.isIndianCompany === true && record.country !== 'India') errors.push('confirmed Indian companies require country India');
  if (record.verified === true && (!record.sourceUrl || !record.lastVerified)) {
    errors.push('verified companies require sourceUrl and lastVerified');
  }
  return errors;
}

export function validateInternship(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return ['record must be a JSON object'];
  const errors = ensureRequired(record, [
    'id', 'title', 'companyId', 'companyName', 'field', 'skills', 'city', 'state',
    'mode', 'durationMonths', 'stipendMin', 'stipendMax', 'isPaid', 'eligibility',
    'companyType', 'applyUrl', 'source', 'verified', 'lastVerified', 'deadline',
    'description', 'searchTokens', 'degree', 'branches', 'specializations',
    'yearOfStudy', 'programType', 'durationText', 'isIndianCompany'
  ]);
  if (record.field != null && !FIELDS.includes(record.field)) errors.push('field is not a supported internship field');
  if (record.companyType != null && !COMPANY_TYPES.includes(record.companyType)) errors.push('companyType is not supported');
  if (record.eligibility != null && typeof record.eligibility !== 'string') errors.push('eligibility must be text or null');
  if (record.mode != null && !MODES.includes(record.mode)) errors.push('mode is not supported');
  if (record.durationMonths != null && !DURATIONS.includes(record.durationMonths)) errors.push('durationMonths is not supported');
  if (!Array.isArray(record.degree) || record.degree.some(value => !DEGREES.some(item => item.id === value))) {
    errors.push('degree must contain supported degree IDs');
  }
  if (!Array.isArray(record.branches) || record.branches.some(value =>
    value !== 'all' && !ENGINEERING_BRANCHES.some(item => item.id === value)
  )) errors.push('branches must contain supported engineering branch IDs or all');
  if (!Array.isArray(record.specializations) || record.specializations.some(value =>
    !MBA_SPECIALIZATIONS.some(item => item.id === value)
  )) errors.push('specializations must contain supported MBA specialization IDs');
  if (!Array.isArray(record.yearOfStudy) || record.yearOfStudy.some(value =>
    !STUDY_YEARS.some(item => item.id === value)
  )) errors.push('yearOfStudy must contain supported year IDs');
  if (record.programType != null && !PROGRAM_TYPES.includes(record.programType)) errors.push('programType is not supported');
  if (typeof record.isIndianCompany !== 'boolean') errors.push('isIndianCompany must be boolean');
  if (record.isIndianCompany !== true) errors.push('internships must belong to a confirmed Indian company');
  if (record.state != null && !INDIAN_STATES.includes(record.state)) errors.push('state is not supported');
  if (record.city != null && (!record.state || !CITIES_BY_STATE[record.state]?.includes(record.city))) {
    errors.push('city is not listed for the selected state');
  }
  if (record.stipendMin != null && typeof record.stipendMin !== 'number') errors.push('stipendMin must be a number or null');
  if (record.stipendMax != null && typeof record.stipendMax !== 'number') errors.push('stipendMax must be a number or null');
  if (record.stipendMin != null && record.stipendMax != null && record.stipendMin > record.stipendMax) {
    errors.push('stipendMin cannot exceed stipendMax');
  }
  if (record.isPaid != null && typeof record.isPaid !== 'boolean') errors.push('isPaid must be boolean or null');
  if (!Array.isArray(record.skills) || !Array.isArray(record.searchTokens)) errors.push('skills and searchTokens must be arrays');
  if (typeof record.verified !== 'boolean') errors.push('verified must be boolean');
  if (!isUrl(record.applyUrl) || !isUrl(record.source) || !isUrl(record.sourceUrl)) errors.push('applyUrl, source, and sourceUrl must be valid HTTP(S) URLs or null');
  if (record.verified === true && (!record.sourceUrl || !record.lastVerified)) {
    errors.push('verified internships require sourceUrl and lastVerified');
  }
  if (record.deadline != null && Number.isNaN(Date.parse(record.deadline))) errors.push('deadline must be an ISO date or null');
  return errors;
}

export async function hasAdminAccess(uid) {
  if (!uid) return false;
  const { data, error } = await requireSupabase().from('admins')
    .select('user_id')
    .eq('user_id', uid)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function saveCompany(uid, record) {
  const errors = validateCompany(record);
  if (errors.length) throw new Error(errors.join('; '));
  if (!await hasAdminAccess(uid)) throw new Error('Admin access is required.');
  const { error } = await requireSupabase().from('companies').upsert({
    id: record.id,
    name: record.name,
    sector: record.sector,
    type: record.type,
    city: record.city,
    state: record.state,
    country: record.country,
    hq_city: record.hqCity,
    hq_state: record.hqState,
    ownership: record.ownership,
    group_name: record.groupName,
    is_indian_company: record.isIndianCompany,
    needs_review: record.needsReview,
    website: record.website,
    careers_url: record.careersUrl,
    logo: record.logo,
    verified: record.verified,
    source_url: record.sourceUrl || null,
    last_verified: record.lastVerified,
    is_demo: record.isDemo === true,
    data: record
  }, { onConflict: 'id' });
  if (error) throw error;
  invalidateCatalogCache();
}

export async function deleteCompany(uid, id) {
  if (!await hasAdminAccess(uid)) throw new Error('Admin access is required.');
  const { error } = await requireSupabase().from('companies').delete().eq('id', id);
  if (error) throw error;
  invalidateCatalogCache();
}

export async function saveInternship(uid, record) {
  const errors = validateInternship(record);
  if (errors.length) throw new Error(errors.join('; '));
  if (!await hasAdminAccess(uid)) throw new Error('Admin access is required.');
  const { data: company, error: companyError } = await requireSupabase().from('companies')
    .select('id,name,type,is_indian_company,needs_review')
    .eq('id', record.companyId)
    .maybeSingle();
  if (companyError) throw companyError;
  if (!company) throw new Error('companyId does not refer to an existing organization.');
  if (record.companyName !== company.name || record.companyType !== company.type) {
    throw new Error('companyName and companyType must match the linked company record.');
  }
  if (company.is_indian_company !== true || company.needs_review === true) {
    throw new Error('Internships can only be linked to confirmed Indian organizations.');
  }
  const { error } = await requireSupabase().from('internships').upsert({
    id: record.id,
    title: record.title,
    company_id: record.companyId,
    company_name: record.companyName,
    degree: record.degree,
    branches: record.branches,
    specializations: record.specializations,
    year_of_study: record.yearOfStudy,
    program_type: record.programType,
    duration_text: record.durationText,
    is_indian_company: record.isIndianCompany,
    field: record.field,
    skills: record.skills,
    city: record.city,
    state: record.state,
    mode: record.mode,
    duration_months: record.durationMonths,
    stipend_min: record.stipendMin,
    stipend_max: record.stipendMax,
    is_paid: record.isPaid,
    eligibility: record.eligibility,
    company_type: record.companyType,
    apply_url: record.applyUrl,
    source_url: record.sourceUrl || record.source || null,
    verified: record.verified,
    last_verified: record.lastVerified,
    deadline: record.deadline,
    description: record.description,
    search_tokens: record.searchTokens,
    is_demo: record.isDemo === true,
    data: record
  }, { onConflict: 'id' });
  if (error) throw error;
  invalidateCatalogCache();
}

export async function deleteInternship(uid, id) {
  if (!await hasAdminAccess(uid)) throw new Error('Admin access is required.');
  const { error } = await requireSupabase().from('internships').delete().eq('id', id);
  if (error) throw error;
  invalidateCatalogCache();
}
