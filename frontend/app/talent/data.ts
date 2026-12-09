import { api, type ApiResult } from '../../lib/api';
import type { MyCourses, ProgramList } from '../../lib/programs';
import type { MyPassport, TaxonomySkill } from '../../lib/talent';

// Server-side reads for the talent workspace, straight from the API with the session's bearer token.

export const getPrograms = (token: string) => api<ProgramList>('/programs', { method: 'GET', token });
export const getMyCourses = (token: string) => api<MyCourses>('/talent/courses/me', { method: 'GET', token });
export const getPassport = (token: string) => api<MyPassport>('/passport/me', { method: 'GET', token });
export const getTaxonomy = (token: string) => api<{ version: string; skills: TaxonomySkill[] }>('/taxonomy/skills', { method: 'GET', token });

/** Cohort and program ids the person is enrolled in. */
export function enrolment(result: ApiResult<MyCourses>): { cohorts: string[]; programs: string[] } {
  const taken = result.ok ? result.data.coursesTaken : [];
  return { cohorts: taken.map((t) => t.cohort.id), programs: taken.map((t) => t.program.id) };
}

/** The first failure's message, for one alert at the top of a page. */
export function firstError(...results: ApiResult<unknown>[]): string | null {
  for (const r of results) if (!r.ok) return r.message;
  return null;
}
