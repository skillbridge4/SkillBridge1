import { ENGINEERING_BRANCHES, SEARCH_ALIASES, STIPEND_RANGES } from '../constants.js';

export function normalizeSearchText(value = '') {
  return String(value)
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function getSearchPhrases(record) {
  const fields = [
    record.title,
    record.companyName,
    record.company,
    record.companyType,
    record.field,
    record.city,
    record.state,
    record.country,
    record.hqCity,
    record.hqState,
    record.ownership,
    record.groupName,
    record.eligibility,
    record.degree || [],
    record.branches || [],
    record.specializations || [],
    record.yearOfStudy || [],
    record.programType,
    ...(record.skills || []),
    ...(record.searchTokens || [])
  ];
  return normalizeSearchText(fields.filter(Boolean).join(' '));
}

function includesValue(values, selected) {
  const list = Array.isArray(values) ? values : values == null ? [] : [values];
  return list.includes(selected);
}

function canonicalBranchId(value) {
  const normalized = normalizeSearchText(value);
  return ENGINEERING_BRANCHES.find(branch =>
    [branch.id, branch.label, ...branch.aliases].some(alias => normalizeSearchText(alias) === normalized)
  )?.id || String(value).trim();
}

export function normalizeBranchFilter(value) {
  const values = Array.isArray(value) ? value : String(value || '').split(',');
  return [...new Set(values
    .map(item => String(item).trim())
    .filter(item => item && item !== 'all')
    .map(canonicalBranchId))];
}

function matchesEligibility(recordValue, selected) {
  const text = normalizeSearchText(recordValue);
  const words = new Set(text.split(' '));
  if (!text) return false;
  if (selected === 'Undergraduate') {
    return words.has('undergraduate') || words.has('ug') || text.includes('be btech');
  }
  if (selected === 'Graduate') {
    return words.has('graduate') || words.has('postgraduate') || words.has('pg');
  }
  if (selected === 'Recent graduate') {
    return text.includes('recent graduate') || text.includes('recently graduated');
  }
  return text === normalizeSearchText(selected) || text.includes(normalizeSearchText(selected));
}

function queryGroups(search) {
  const normalized = normalizeSearchText(search);
  if (!normalized) return [];
  const aliases = Object.entries(SEARCH_ALIASES)
    .map(([key, values]) => [normalizeSearchText(key), values.map(normalizeSearchText)]);
  const exactAlias = aliases.find(([key]) => key === normalized);
  if (exactAlias) return [[normalized, ...exactAlias[1]]];
  return normalized.split(' ').map(term => {
    const alias = aliases.find(([key]) => key === term);
    return [term, ...(alias?.[1] || [])];
  });
}

export function matchesSearch(record, search) {
  const groups = queryGroups(search);
  if (!groups.length) return true;
  const searchable = getSearchPhrases(record);
  return groups.every(group => group.some(phrase => searchable.includes(phrase)));
}

function isWithinStipendRange(record, rangeId) {
  const range = STIPEND_RANGES.find(item => item.id === rangeId);
  if (!range) return false;
  if (record.stipendMin == null && record.stipendMax == null) return false;
  const min = record.stipendMin ?? record.stipendMax;
  const max = record.stipendMax ?? record.stipendMin;
  return (range.max == null || min <= range.max) && max >= range.min;
}

function isDeadlineSoon(deadline, now) {
  if (!deadline) return false;
  const end = new Date(`${deadline}T23:59:59`);
  const start = new Date(now);
  return !Number.isNaN(end.getTime())
    && end >= start
    && end <= new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
}

export function filterInternships(records, filters = {}, now = new Date()) {
  const query = filters.q ?? filters.search ?? '';
  const selectedBranches = normalizeBranchFilter(filters.branch);
  const companiesById = filters.companiesById;
  return records.filter(record => {
    if (record.isDemo === true && filters.includeDemoData !== true) return false;
    if (record.isIndianCompany !== true || record.needsReview === true) return false;
    const company = companiesById instanceof Map
      ? companiesById.get(record.companyId)
      : companiesById?.[record.companyId];
    const searchableRecord = {
      ...record,
      sector: record.sector ?? company?.sector,
      ownership: record.ownership ?? company?.ownership,
      groupName: record.groupName ?? company?.groupName
    };
    if (!matchesSearch(searchableRecord, query)) return false;
    if (filters.field && filters.field !== 'all' && record.field !== filters.field) return false;
    if (filters.degree && filters.degree !== 'all'
      && !includesValue(record.degree, filters.degree)) return false;
    if (selectedBranches.length
      && !includesValue(record.branches, 'all')
      && !selectedBranches.some(branch => includesValue(record.branches, branch))) return false;
    if (filters.specialization && filters.specialization !== 'all'
      && !includesValue(record.specializations, filters.specialization)) return false;
    if (filters.studyYear && filters.studyYear !== 'all'
      && !includesValue(record.yearOfStudy, filters.studyYear)) return false;
    if (filters.programType && filters.programType !== 'all'
      && record.programType !== filters.programType) return false;
    if (filters.state && filters.state !== 'all' && record.state !== filters.state) return false;
    if (filters.city && filters.city !== 'all' && record.city !== filters.city) return false;
    if (filters.mode && filters.mode !== 'all' && record.mode !== filters.mode) return false;
    if (filters.duration && filters.duration !== 'all'
      && String(record.durationMonths) !== String(filters.duration)) return false;
    if (filters.companyType && filters.companyType !== 'all'
      && record.companyType !== filters.companyType) return false;
    if (filters.sector && filters.sector !== 'all'
      && (record.sector ?? company?.sector) !== filters.sector) return false;
    if (filters.ownership && filters.ownership !== 'all'
      && (record.ownership ?? company?.ownership) !== filters.ownership) return false;
    if (filters.eligibility && filters.eligibility !== 'all'
      && !matchesEligibility(record.eligibility, filters.eligibility)) return false;
    if (filters.paid === 'paid' && record.isPaid !== true) return false;
    if (filters.paid === 'unpaid' && record.isPaid !== false) return false;
    if (filters.paid === 'unknown' && record.isPaid != null) return false;
    if (filters.stipendRange && filters.stipendRange !== 'all'
      && !isWithinStipendRange(record, filters.stipendRange)) return false;
    if (filters.verifiedOnly && record.verified !== true) return false;
    if (filters.deadlineSoon && !isDeadlineSoon(record.deadline, now)) return false;
    return true;
  });
}

export function filterCompanies(records, filters = {}, internshipCounts = new Map()) {
  const query = filters.q ?? filters.search ?? '';
  const countFor = companyId => internshipCounts instanceof Map
    ? internshipCounts.get(companyId) || 0
    : internshipCounts[companyId] || 0;
  return records.filter(company => {
    if (company.isDemo === true && filters.includeDemoData !== true) return false;
    if (company.isIndianCompany !== true || company.needsReview === true) return false;
    const searchableCompany = {
      title: company.name,
      companyName: company.name,
      companyType: company.type,
      field: company.sector,
      ownership: company.ownership,
      groupName: company.groupName,
      city: company.hqCity ?? company.city,
      state: company.hqState ?? company.state,
      country: company.country,
      skills: [],
      searchTokens: [
        company.description,
        ...(filters.programTitlesByCompany?.get?.(company.id) || [])
      ].filter(Boolean)
    };
    if (!matchesSearch(searchableCompany, query)) return false;
    if (filters.sector && filters.sector !== 'all' && company.sector !== filters.sector) return false;
    if (filters.ownership && filters.ownership !== 'all' && company.ownership !== filters.ownership) return false;
    if (filters.type && filters.type !== 'all' && company.type !== filters.type) return false;
    if (filters.state && filters.state !== 'all'
      && (company.hqState ?? company.state) !== filters.state) return false;
    if (filters.city && filters.city !== 'all'
      && (company.hqCity ?? company.city) !== filters.city) return false;
    if (filters.hasInternships === true && countFor(company.id) === 0) return false;
    return true;
  });
}

function compareNullable(a, b, direction = 1) {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return (a < b ? -1 : a > b ? 1 : 0) * direction;
}

export function sortInternships(records, sort = 'relevance', search = '') {
  const query = normalizeSearchText(search);
  return [...records].sort((a, b) => {
    if (sort === 'newest') return compareNullable(a.postedDate, b.postedDate, -1);
    if (sort === 'deadline') return compareNullable(a.deadline, b.deadline);
    if (sort === 'stipend') {
      return compareNullable(a.stipendMax ?? a.stipendMin, b.stipendMax ?? b.stipendMin, -1);
    }
    if (!query) return a.title.localeCompare(b.title);
    const aScore = query.split(' ').filter(term => getSearchPhrases(a).includes(term)).length;
    const bScore = query.split(' ').filter(term => getSearchPhrases(b).includes(term)).length;
    return bScore - aScore || a.title.localeCompare(b.title);
  });
}
