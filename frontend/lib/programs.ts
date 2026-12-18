// Courses (programs and their scheduled cohorts) as the API serves them:
//   GET  /programs                         public catalogue
//   GET  /talent/courses/me                the signed-in person's enrolments
//   POST /talent/courses/:cohortId/enroll  join a cohort
// Kept free of React and Next so the rules are unit-tested.

import { pathwayFor, type PathwayId } from './journey';

export type ProgramCategory = { id: string; slug: string; name: string; sector: string };
export type CohortStatus = 'UPCOMING' | 'ACTIVE' | 'COMPLETED';
export type Cohort = {
  id: string; programId: string; title: string; status: CohortStatus; startDate: string; endDate: string | null;
  state: string; lga: string; venue: string | null; capacity: number;
};
export type Program = {
  id: string; slug: string; title: string; description: string; level: string; imageUrl?: string | null;
  categories: ProgramCategory[]; cohorts: Cohort[];
};
export type ProgramList = { total: number; programs: Program[] };
export type EnrollmentDetails = {
  id?: string;
  status: string;
  decisionReason?: string | null;
  attendanceInstructions?: string | null;
  externalLink?: string | null;
};
export type MyCourses = {
  enrollmentRequests?: (EnrollmentDetails & { id: string; cohortId: string })[];
  coursesTaken: (EnrollmentDetails & { enrollmentId: string; cohort: { id: string; title: string; status: CohortStatus }; program: { id: string; title: string } })[];
  upcomingCourses: Program[];
};

/** The workspace pathway a category clearly belongs to, or null when its name does not say. */
export function categoryPathway(category: ProgramCategory): PathwayId | null {
  return pathwayFor(category.name) ?? pathwayFor(category.slug.replace(/-/g, ' '));
}

/** Like categoryPathway, falling back on the sector; picks the card photo. */
export function pathwayOfCategory(category: ProgramCategory): PathwayId {
  return categoryPathway(category) ?? (category.sector === 'TECH' ? 'software' : 'networks');
}

export function pathwayOfProgram(program: Program): PathwayId {
  return program.categories[0] ? pathwayOfCategory(program.categories[0]) : 'networks';
}

/** A program is for this person when any of its categories clearly sits in their pathway. */
export function programFits(program: Program, mine: PathwayId | null): boolean {
  return mine !== null && program.categories.some((c) => categoryPathway(c) === mine);
}

/** The cohort someone can join now: one under way first, else the next to start. */
export function openCohort(program: Program): Cohort | null {
  const open = program.cohorts.filter((c) => c.status !== 'COMPLETED');
  return open.find((c) => c.status === 'ACTIVE') ?? [...open].sort((a, b) => a.startDate.localeCompare(b.startDate))[0] ?? null;
}

/** The cohort of this program the person is already in, if any. */
export function enrolledCohort(program: Program, enrolledCohortIds: string[]): Cohort | null {
  return program.cohorts.find((c) => enrolledCohortIds.includes(c.id)) ?? null;
}

export function levelLabel(level: string): string {
  return level ? level.charAt(0) + level.slice(1).toLowerCase() : '';
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
function day(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : DATE.format(date);
}

/** "1 Dec 2026 – 30 Jan 2027" (or the start date alone when the end is open). */
export function cohortDates(cohort: Cohort): string {
  return cohort.endDate ? `${day(cohort.startDate)} – ${day(cohort.endDate)}` : `Starts ${day(cohort.startDate)}`;
}

/** Whole weeks between the start and end dates, or null when the cohort has no end date. */
export function cohortWeeks(cohort: Cohort): number | null {
  if (!cohort.endDate) return null;
  const days = (Date.parse(`${cohort.endDate.slice(0, 10)}T00:00:00Z`) - Date.parse(`${cohort.startDate.slice(0, 10)}T00:00:00Z`)) / 86400000;
  return Number.isFinite(days) && days > 0 ? Math.max(1, Math.round(days / 7)) : null;
}

export function cohortPlace(cohort: Cohort): string {
  return [cohort.venue, cohort.lga, cohort.state].filter(Boolean).join(', ');
}

/** Categories that appear on at least one program, in first-seen order, for the filter row. */
export function categoriesIn(programs: Program[]): ProgramCategory[] {
  const seen = new Map<string, ProgramCategory>();
  for (const p of programs) for (const c of p.categories) if (!seen.has(c.slug)) seen.set(c.slug, c);
  return [...seen.values()];
}

/** Programs in the chosen category (or all), with the ones that fit this person first. */
export function programsShown(programs: Program[], filter: string, mine: PathwayId | null): Program[] {
  const list = programs.filter((p) => filter === 'all' || p.categories.some((c) => c.slug === filter));
  return [...list].sort((a, b) => Number(programFits(b, mine)) - Number(programFits(a, mine)));
}
