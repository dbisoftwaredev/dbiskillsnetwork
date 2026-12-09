// Catalogue for the local demo only (see lib/demo.ts), in the shapes GET /taxonomy/skills and
// GET /programs return. Nothing here is used by a production build.
import type { Program } from './programs';
import type { TaxonomySkill } from './talent';

const D: Record<string, [slug: string, name: string]> = {
  ran: ['rf-ran-4g-5g', 'RF/RAN & 4G/5G Engineering'], fibre: ['fibre-transmission', 'Fibre & Transmission'],
  ip: ['ip-networking-noc', 'IP Networking & NOC'], sec: ['cybersecurity-cloud', 'Cybersecurity & Cloud'], data: ['data-analytics', 'Data Analytics'],
};

export const TAXONOMY: TaxonomySkill[] = ([
  ['RF drive test & optimisation', 'ran'], ['4G/5G BTS & gNodeB integration', 'ran'],
  ['Fusion splicing', 'fibre'], ['OTDR testing', 'fibre'], ['FTTH installation', 'fibre'],
  ['IP routing & switching', 'ip'], ['Network monitoring (NOC)', 'ip'], ['Linux administration', 'ip'],
  ['Network security', 'sec'], ['Cloud networking', 'sec'], ['SQL for analysis', 'data'], ['Data dashboards', 'data'],
] as const).map(([name, d], i) => ({
  id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, description: name, domainSlug: D[d][0], domainName: D[d][1],
}));

const category = (slug: string, name: string, sector: string) => ({ id: `cat-${slug}`, slug, name, sector });

export const PROGRAMS: Program[] = [
  {
    id: 'prog-fibre', slug: 'fibre-digital-infrastructure', title: 'Fibre Optics & Digital Infrastructure', level: 'FOUNDATION',
    description: 'Hands-on fibre splicing, OTDR fault diagnostics, and tower and solar power readiness for telecoms deployment.',
    categories: [category('fibre-optics-transmission', 'Fibre Optics & Transmission', 'TELECOMMS'), category('ip-networking-noc', 'IP Networking & NOC', 'ICT')],
    cohorts: [{ id: '10000000-0000-4000-8000-000000000001', programId: 'prog-fibre', title: 'Cohort 1', status: 'ACTIVE', startDate: '2026-12-01', endDate: '2027-01-30', state: 'Delta', lga: 'Warri North', venue: 'Community Digital Hub', capacity: 100 }],
  },
  {
    id: 'prog-cloud', slug: 'ict-cloud-workplace-readiness', title: 'ICT, Cloud & Workplace Tech Bootcamp', level: 'FOUNDATION',
    description: 'Applied workplace ICT, cloud fundamentals and cybersecurity hygiene for remote and regional digital jobs.',
    categories: [category('cloud-devops', 'Cloud & DevOps', 'TECH'), category('cybersecurity-soc', 'Cybersecurity & SOC', 'TECH')],
    cohorts: [{ id: '10000000-0000-4000-8000-000000000002', programId: 'prog-cloud', title: 'Cohort 2', status: 'UPCOMING', startDate: '2027-01-15', endDate: '2027-03-15', state: 'Lagos', lga: 'Ikeja', venue: null, capacity: 100 }],
  },
  {
    id: 'prog-data', slug: 'data-analytics-applied-ai', title: 'Data Analytics & Applied AI', level: 'INTERMEDIATE',
    description: 'Clean, query and present data with SQL and dashboards, then apply simple machine-learning models to real cases.',
    categories: [category('data-analytics-applied-ai', 'Data Analytics & Applied AI', 'TECH')],
    cohorts: [{ id: '10000000-0000-4000-8000-000000000003', programId: 'prog-data', title: 'Cohort 1', status: 'UPCOMING', startDate: '2027-02-01', endDate: null, state: 'FCT', lga: 'Abuja Municipal', venue: null, capacity: 60 }],
  },
];
