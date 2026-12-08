// Roadmap, courses and credentials for the talent workspace.
//
// UI prototype only: everything here is sample data with pure rules on top, so the screens can be
// designed and reviewed before the verification, learning and passport APIs exist. Organisations and
// courses are fictional and marked "(sample)". Kept free of React and Next so the rules are unit-tested.

export type PathwayId = 'data' | 'software' | 'cloud' | 'networks' | 'design' | 'content';

export const PATHWAYS: Record<PathwayId, { name: string; role: string; photo: string; match: RegExp }> = {
  data: { name: 'Data & AI', role: 'Data Analyst', photo: 't-data', match: /data|analytics|business analyst|machine learning|\bai\b|\bbi\b/i },
  software: { name: 'Software engineering', role: 'Software Developer', photo: 't-software', match: /software|developer|frontend|backend|mobile|programmer|full.?stack/i },
  cloud: { name: 'Cloud & cybersecurity', role: 'Cloud Support Engineer', photo: 't-cloud', match: /cloud|cyber|security|devops|\bsoc\b/i },
  networks: { name: 'Networks & telecom', role: 'Network Engineer', photo: 't-network', match: /network|telecom|fibre|fiber|\bnoc\b|\brf\b|\bran\b|field|technician/i },
  design: { name: 'UI/UX & product design', role: 'UI/UX Designer', photo: 't-design', match: /design|\bux\b|\bui\b|product/i },
  content: { name: 'Digital content & media', role: 'Content Creator', photo: 't-content', match: /content|media|video|creator|writer|editor/i },
};

/** The pathway a typed target role belongs to, or null when we cannot tell yet. */
export function pathwayFor(role: string | null | undefined): PathwayId | null {
  const text = role?.trim();
  if (!text) return null;
  return (Object.keys(PATHWAYS) as PathwayId[]).find((id) => PATHWAYS[id].match.test(text)) ?? null;
}

export type Course = {
  id: string; title: string; pathway: PathwayId; provider: string; level: 'Beginner' | 'Intermediate';
  format: string; weeks: number; skills: string[]; summary: string;
  /** ENROL starts straight away; APPLY is a sponsored or cohort place that needs an application. */
  entry: 'ENROL' | 'APPLY';
};

const DBI = 'Digital Bridge Institute (sample)';
const PARTNER = 'Partner course (sample)';

export const COURSES: Course[] = [
  { id: 'da-1', title: 'Data analysis foundations', pathway: 'data', provider: DBI, level: 'Beginner', format: 'Online, self-paced', weeks: 4, entry: 'ENROL',
    skills: ['Spreadsheets', 'Data cleaning', 'Descriptive statistics'], summary: 'Start here: clean a messy dataset, summarise it and explain what it says.' },
  { id: 'da-2', title: 'SQL for analysts', pathway: 'data', provider: DBI, level: 'Beginner', format: 'Online, mentored', weeks: 5, entry: 'ENROL',
    skills: ['SQL for analysis', 'Joins and aggregation'], summary: 'Query real tables, join them and answer business questions with SQL.' },
  { id: 'da-3', title: 'Dashboards and data storytelling', pathway: 'data', provider: PARTNER, level: 'Intermediate', format: 'Cohort, 6 weeks', weeks: 6, entry: 'APPLY',
    skills: ['Data dashboards', 'Data storytelling'], summary: 'Build a dashboard from a brief and present it to a reviewer.' },
  { id: 'sw-1', title: 'Web foundations: HTML, CSS and JavaScript', pathway: 'software', provider: DBI, level: 'Beginner', format: 'Online, self-paced', weeks: 6, entry: 'ENROL',
    skills: ['HTML & CSS', 'JavaScript'], summary: 'Build and publish your first responsive pages.' },
  { id: 'sw-2', title: 'Building APIs with Node.js', pathway: 'software', provider: PARTNER, level: 'Intermediate', format: 'Cohort, 8 weeks', weeks: 8, entry: 'APPLY',
    skills: ['REST APIs', 'Databases', 'Git'], summary: 'Design, build and test a small service with a mentor reviewing your code.' },
  { id: 'cl-1', title: 'Linux and cloud essentials', pathway: 'cloud', provider: DBI, level: 'Beginner', format: 'Online, self-paced', weeks: 5, entry: 'ENROL',
    skills: ['Linux administration', 'Cloud networking'], summary: 'Run servers, manage users and deploy a simple workload.' },
  { id: 'cl-2', title: 'Security operations basics', pathway: 'cloud', provider: PARTNER, level: 'Intermediate', format: 'Cohort, 6 weeks', weeks: 6, entry: 'APPLY',
    skills: ['Security monitoring', 'Incident response'], summary: 'Work through monitored alerts in a simulated operations centre.' },
  { id: 'nw-1', title: 'IP networking foundations', pathway: 'networks', provider: DBI, level: 'Beginner', format: 'Online, self-paced', weeks: 5, entry: 'ENROL',
    skills: ['IP routing & switching', 'Troubleshooting'], summary: 'Addressing, routing and switching, with hands-on fault finding.' },
  { id: 'nw-2', title: 'Fibre optics: splicing and testing lab', pathway: 'networks', provider: DBI, level: 'Intermediate', format: 'In-person lab', weeks: 3, entry: 'APPLY',
    skills: ['Fusion splicing', 'OTDR testing'], summary: 'Supervised lab time on splicing and reading test traces.' },
  { id: 'ds-1', title: 'UX research and wireframing', pathway: 'design', provider: DBI, level: 'Beginner', format: 'Online, mentored', weeks: 5, entry: 'ENROL',
    skills: ['User research', 'Wireframing'], summary: 'Interview users, map their journey and sketch a solution.' },
  { id: 'ds-2', title: 'Interface design and prototyping', pathway: 'design', provider: PARTNER, level: 'Intermediate', format: 'Cohort, 6 weeks', weeks: 6, entry: 'APPLY',
    skills: ['Interface design', 'Prototyping'], summary: 'Design a mobile flow and test a clickable prototype.' },
  { id: 'ct-1', title: 'Mobile video storytelling', pathway: 'content', provider: DBI, level: 'Beginner', format: 'Online, self-paced', weeks: 4, entry: 'ENROL',
    skills: ['Video editing', 'Storytelling'], summary: 'Plan, shoot and edit short videos for a mobile-first audience.' },
];

export type Stage = {
  id: string; name: string; body: string; skills: string[]; courseId?: string;
  action?: { label: string; href: string };
};
export type Roadmap = { pathway: PathwayId; role: string; stages: Stage[] };

const STAGE_NAMES = ['Start here', 'Build core skills', 'Practise on real work'];
const STAGE_BODY = [
  'Begin with the foundations every role in this pathway relies on.',
  'Add the tools employers ask for by name.',
  'Apply what you have learned to a brief a reviewer can assess.',
];

/** Five stages: three learning stages from the pathway's courses, then verification and visibility. */
export function roadmapFor(role: string | null | undefined): Roadmap | null {
  const pathway = pathwayFor(role);
  if (!pathway) return null;
  const courses = COURSES.filter((c) => c.pathway === pathway);
  const learning: Stage[] = STAGE_NAMES.map((name, i) => {
    const course = courses[Math.min(i, courses.length - 1)];
    const repeated = i > courses.length - 1; // short pathways reuse their last course; no second enrol prompt
    return { id: `learn-${i + 1}`, name, body: STAGE_BODY[i], skills: repeated ? [] : course.skills, courseId: repeated ? undefined : course.id };
  });
  return {
    pathway, role: role!.trim(),
    stages: [
      ...learning,
      { id: 'verify', name: 'Get verified', body: 'Submit your skills, certificates and experience. Each one is checked before it can be shown.', skills: [], action: { label: 'Add a credential', href: '/talent/credentials' } },
      { id: 'share', name: 'Get found', body: 'Share a public profile that only shows what has been verified.', skills: [], action: { label: 'View your profile', href: '/talent/profile' } },
    ],
  };
}

export type StageState = 'done' | 'current' | 'next';

/** A learning stage is done once its course is started; the first unfinished stage is the current one. */
export function stageStates(roadmap: Roadmap, started: string[], verifiedCount: number): StageState[] {
  const done = roadmap.stages.map((s) => (s.courseId ? started.includes(s.courseId) : s.id === 'verify' ? verifiedCount > 0 : false));
  const current = done.indexOf(false);
  return done.map((d, i) => (d ? 'done' : i === current ? 'current' : 'next'));
}

/** The course to put in front of someone first: their current stage's course, else the pathway's opener. */
export function recommendedCourse(roadmap: Roadmap, started: string[]): Course | null {
  const stage = roadmap.stages.find((s) => s.courseId && !started.includes(s.courseId));
  return COURSES.find((c) => c.id === stage?.courseId) ?? null;
}

// ---------------------------------------------------------------------------------------------
// Credentials. People can add anything; only verified items are ever shown publicly.

export type ClaimType = 'SKILL' | 'CERTIFICATION' | 'ROLE' | 'ACHIEVEMENT';
export type ClaimStatus = 'TEST_DUE' | 'IN_REVIEW' | 'VERIFIED';
/** Two ways to prove a claim: a certificate we check and follow with a short quiz, or, with no certificate, a skills test. */
export type ProofRoute = 'CERTIFICATE' | 'TEST';
export type QuizResult = { score: number; total: number; passed: boolean };
export type Claim = {
  id: string; type: ClaimType; title: string; issuer: string; year: string; evidenceUrl: string;
  status: ClaimStatus; route: ProofRoute; fileName?: string; quiz?: QuizResult; verifiedBy?: string; note?: string;
};

export const CLAIM_TYPES: Record<ClaimType, { label: string; plural: string; issuerLabel: string; titleHint: string }> = {
  SKILL: { label: 'Skill', plural: 'Skills', issuerLabel: 'Where you used it', titleHint: 'For example, SQL for analysis' },
  CERTIFICATION: { label: 'Certification', plural: 'Certifications', issuerLabel: 'Issued by', titleHint: 'For example, Data Analysis Foundations' },
  ROLE: { label: 'Professional role', plural: 'Experience', issuerLabel: 'Organization', titleHint: 'For example, Data Intern' },
  ACHIEVEMENT: { label: 'Achievement', plural: 'Achievements', issuerLabel: 'Awarded by', titleHint: 'For example, Capstone project: sales dashboard' },
};
export const CLAIM_STATUS: Record<ClaimStatus, { label: string; hint: string }> = {
  VERIFIED: { label: 'Verified', hint: 'Shown on your public profile' },
  IN_REVIEW: { label: 'In review', hint: 'Hidden until verified' },
  TEST_DUE: { label: 'Test to take', hint: 'Hidden until you pass' },
};
export const ROUTES: Record<ProofRoute, { label: string; hint: string }> = {
  CERTIFICATE: { label: 'Yes, I have one', hint: 'Upload it. We check it and ask a short quiz to confirm the skill behind it.' },
  TEST: { label: 'No, test me instead', hint: 'No certificate needed. Take a skills test and prove what you can do.' },
};

/** Starting examples so the screens are not empty in review. Replaced by real records once the API exists. */
export const SAMPLE_CLAIMS: Claim[] = [
  { id: 's-1', type: 'SKILL', title: 'SQL for analysis', issuer: 'Practical assessment', year: '2026', evidenceUrl: '', status: 'VERIFIED', route: 'TEST', quiz: { score: 5, total: 5, passed: true }, verifiedBy: 'DBI assessor (sample)' },
  { id: 's-2', type: 'SKILL', title: 'Data dashboards', issuer: 'Reviewed work sample', year: '2026', evidenceUrl: '', status: 'VERIFIED', route: 'TEST', quiz: { score: 4, total: 5, passed: true }, verifiedBy: 'DBI assessor (sample)' },
  { id: 's-3', type: 'CERTIFICATION', title: 'Data Analysis Foundations', issuer: DBI, year: '2026', evidenceUrl: '', status: 'VERIFIED', route: 'CERTIFICATE', fileName: 'data-analysis-foundations.pdf', quiz: { score: 3, total: 3, passed: true }, verifiedBy: 'Issuer record (sample)' },
  { id: 's-4', type: 'ROLE', title: 'Data Intern', issuer: 'Northwind Networks (sample)', year: '2025', evidenceUrl: '', status: 'IN_REVIEW', route: 'CERTIFICATE', fileName: 'reference-letter.pdf', quiz: { score: 2, total: 3, passed: true } },
  { id: 's-5', type: 'SKILL', title: 'Data cleaning', issuer: 'Self-taught', year: '2026', evidenceUrl: '', status: 'TEST_DUE', route: 'TEST' },
];

/** What the sample public page shows while profiles are not connected: a fuller, all-verified record. */
export const PUBLIC_SAMPLE: Claim[] = [
  ...SAMPLE_CLAIMS.filter((c) => c.status === 'VERIFIED'),
  { id: 'p-1', type: 'SKILL', title: 'Data cleaning', issuer: 'Practical assessment', year: '2026', evidenceUrl: '', status: 'VERIFIED', route: 'TEST', verifiedBy: 'DBI assessor (sample)' },
  { id: 'p-2', type: 'ROLE', title: 'Junior Data Analyst', issuer: 'Sahel Telecom (sample)', year: '2026', evidenceUrl: '', status: 'VERIFIED', route: 'CERTIFICATE', verifiedBy: 'Employer confirmation (sample)' },
  { id: 'p-3', type: 'ROLE', title: 'Data Intern', issuer: 'Northwind Networks (sample)', year: '2025', evidenceUrl: '', status: 'VERIFIED', route: 'CERTIFICATE', verifiedBy: 'Employer confirmation (sample)' },
  { id: 'p-4', type: 'CERTIFICATION', title: 'SQL for Analysts', issuer: DBI, year: '2026', evidenceUrl: '', status: 'VERIFIED', route: 'CERTIFICATE', verifiedBy: 'Issuer record (sample)' },
  { id: 'p-5', type: 'ACHIEVEMENT', title: 'Capstone project: sales dashboard', issuer: DBI, year: '2026', evidenceUrl: '', status: 'VERIFIED', route: 'TEST', verifiedBy: 'DBI assessor (sample)' },
];

/** The single rule the public profile is built on: nothing unverified is ever returned. */
export const publicClaims = (claims: Claim[]) => claims.filter((c) => c.status === 'VERIFIED');

export function claimCounts(claims: Claim[]): Record<ClaimStatus, number> {
  return {
    VERIFIED: claims.filter((c) => c.status === 'VERIFIED').length,
    IN_REVIEW: claims.filter((c) => c.status === 'IN_REVIEW').length,
    TEST_DUE: claims.filter((c) => c.status === 'TEST_DUE').length,
  };
}

export type ClaimInput = { type: string; title: string; issuer: string; year: string; evidenceUrl: string; route: string; fileName: string };

/** Field errors for a new credential; an empty object means it can be submitted. */
export function validateClaim(input: ClaimInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!(input.type in CLAIM_TYPES)) errors.type = 'Choose what you are adding.';
  if (!input.title.trim()) errors.title = 'Give it a name.';
  else if (input.title.trim().length > 120) errors.title = 'Use no more than 120 characters.';
  if (input.issuer.trim().length > 120) errors.issuer = 'Use no more than 120 characters.';
  if (input.year && !/^(19|20)\d{2}$/.test(input.year.trim())) errors.year = 'Enter a four-digit year.';
  if (input.evidenceUrl.trim() && !/^https:\/\/\S+\.\S+/.test(input.evidenceUrl.trim())) errors.evidenceUrl = 'Enter a link that starts with https://';
  if (!(input.route in ROUTES)) errors.route = 'Tell us whether you have a certificate.';
  else if (input.route === 'CERTIFICATE' && !input.fileName.trim() && !input.evidenceUrl.trim()) errors.proof = 'Upload your certificate or add a link to it. No certificate? Choose the skills test instead.';
  return errors;
}

/** Every new credential starts with something to take: a short quiz beside a certificate, or a skills test without one. */
export function newClaim(input: ClaimInput, id: string): Claim {
  const route = input.route as ProofRoute;
  return {
    id, type: input.type as ClaimType, title: input.title.trim(), issuer: input.issuer.trim(), year: input.year.trim(),
    evidenceUrl: input.evidenceUrl.trim(), route, fileName: route === 'CERTIFICATE' ? input.fileName.trim() || undefined : undefined, status: 'TEST_DUE',
  };
}

// Assessments. Sample questions only: real ones are set per skill by assessors.
export type Question = { q: string; options: string[]; answer: number };
const DATA_QUESTIONS: Question[] = [
  { q: 'Which SQL clause filters groups after a GROUP BY?', options: ['WHERE', 'HAVING', 'ORDER BY', 'LIMIT'], answer: 1 },
  { q: 'Which chart best shows how a value changes month by month?', options: ['Pie chart', 'Line chart', 'Scatter plot', 'Treemap'], answer: 1 },
  { q: 'A column has a few extreme outliers. Which summary describes a typical value best?', options: ['Mean', 'Maximum', 'Median', 'Range'], answer: 2 },
  { q: 'What does a LEFT JOIN return?', options: ['Only rows that match in both tables', 'Every row from the left table, with matches from the right where they exist', 'Every row from the right table only', 'Every combination of rows from both tables'], answer: 1 },
  { q: 'You find duplicate customer rows. What should you do first?', options: ['Delete every second row', 'Work out which columns define a unique customer', 'Ignore them', 'Average all the numeric columns'], answer: 1 },
];
const GENERAL_QUESTIONS: Question[] = [
  { q: 'A task brief is unclear. What is the best first step?', options: ['Guess and start', 'Ask a clarifying question', 'Wait until someone notices', 'Do a different task'], answer: 1 },
  { q: 'You spot a mistake in work you already delivered. What do you do?', options: ['Hope nobody sees it', 'Report it and fix it', 'Blame the brief', 'Delete the work'], answer: 1 },
  { q: 'What gives a reviewer the strongest proof of a skill?', options: ['A long description', 'A work sample they can open and check', 'A list of tools', 'A friend’s opinion'], answer: 1 },
  { q: 'You will miss a deadline. When should you say so?', options: ['After the deadline', 'Only if asked', 'As early as you know, with a new date', 'Never'], answer: 2 },
  { q: 'You are given personal data to work with. What is the right approach?', options: ['Share it with your team chat', 'Keep a copy for later', 'Use only what the task needs and keep it private', 'Post a sample online'], answer: 2 },
];

export type Assessment = { kind: 'Short quiz' | 'Skills test'; questions: Question[]; passMark: number };

/** With a certificate the quiz is short, because the document carries part of the proof. Without one the test is the proof, so it is longer and stricter. */
export function assessmentFor(claim: Pick<Claim, 'route' | 'title'>): Assessment {
  const bank = /sql|data|dashboard|analy|statistic|spreadsheet/i.test(claim.title) ? DATA_QUESTIONS : GENERAL_QUESTIONS;
  return claim.route === 'CERTIFICATE' ? { kind: 'Short quiz', questions: bank.slice(0, 3), passMark: 2 } : { kind: 'Skills test', questions: bank, passMark: 4 };
}

export function gradeQuiz(assessment: Assessment, answers: (number | null)[]): QuizResult {
  const score = assessment.questions.filter((question, i) => answers[i] === question.answer).length;
  return { score, total: assessment.questions.length, passed: score >= assessment.passMark };
}

/** Passing a skills test verifies the claim. Passing the quiz beside a certificate sends it to a reviewer, who still checks the document. A fail changes nothing but the recorded score. */
export function applyResult(claim: Claim, result: QuizResult): Claim {
  if (claim.status === 'VERIFIED') return claim;
  if (!result.passed) return { ...claim, quiz: result, status: 'TEST_DUE', note: `You scored ${result.score} of ${result.total}. You can try again.` };
  return claim.route === 'TEST'
    ? { ...claim, quiz: result, status: 'VERIFIED', note: undefined, verifiedBy: `Skills test, ${result.score} of ${result.total}` }
    : { ...claim, quiz: result, status: 'IN_REVIEW', note: undefined };
}

export type VerificationStep = { label: string; state: 'done' | 'current' | 'todo' };

/** The steps a claim goes through, for the tracker under each credential. */
export function verificationSteps(claim: Claim): VerificationStep[] {
  const passed = Boolean(claim.quiz?.passed);
  const verified = claim.status === 'VERIFIED';
  const labels = claim.route === 'CERTIFICATE' ? ['Certificate uploaded', 'Short quiz', 'Certificate check', 'Verified'] : ['Submitted', 'Skills test', 'Verified'];
  const done = claim.route === 'CERTIFICATE' ? [true, passed || verified, verified, verified] : [true, passed || verified, verified];
  const current = done.indexOf(false);
  return labels.map((label, i) => ({ label, state: done[i] ? 'done' : i === current ? 'current' : 'todo' }));
}

/** Share handle for the public profile link. */
export function handleFor(name: string | null | undefined, email: string): string {
  const base = (name?.trim() || email.split('@')[0]).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return base.slice(0, 40) || 'profile';
}

/** Turns a share handle back into a display name for the sample public page. */
export const nameFromHandle = (handle: string) =>
  handle.split('-').filter(Boolean).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(' ') || 'Sample Profile';
