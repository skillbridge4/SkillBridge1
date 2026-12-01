import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEGREES,
  ENGINEERING_BRANCHES,
  MBA_SPECIALIZATIONS
} from '../client/src/constants.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const catalogPath = resolve(root, 'data/seed/internships.json');
const internships = JSON.parse(await readFile(catalogPath, 'utf8'));

function normalize(value) {
  return String(value || '').normalize('NFKD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

const academicAliases = new Map(
  [...DEGREES, ...ENGINEERING_BRANCHES, ...MBA_SPECIALIZATIONS]
    .map(({ id, label, aliases }) => [id, [label, ...aliases]])
);

for (const internship of internships) {
  const branchTokens = (internship.branches || []).flatMap(branch =>
    branch === 'all' ? ['All branches'] : academicAliases.get(branch) || [branch]
  );
  internship.searchTokens = [...new Set([
    internship.title,
    internship.companyName,
    internship.field,
    internship.city,
    internship.state,
    internship.programType,
    internship.eligibility,
    ...(internship.degree || []).flatMap(value => academicAliases.get(value) || [value]),
    ...branchTokens,
    ...(internship.specializations || []).flatMap(value => academicAliases.get(value) || [value]),
    ...(internship.yearOfStudy || []),
    ...(internship.skills || [])
  ].flatMap(value => normalize(value).split(' ').filter(Boolean)))];
}

await writeFile(catalogPath, `${JSON.stringify(internships, null, 2)}\n`);
console.log(`Generated search tokens for ${internships.length} internships.`);
