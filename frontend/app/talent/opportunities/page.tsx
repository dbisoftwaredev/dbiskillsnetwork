import { BRAND_NAME } from '../../../lib/brand';
import type { Metadata } from 'next';
import { Alert } from '../../../components/ui';
import { api } from '../../../lib/api';
import {
  APPLICATION_STATUS_LABELS, asApplicationList, asOpportunityList, latestApplication, OPPORTUNITY_TYPE_LABELS,
  type Application, type Opportunity,
} from '../../../lib/opportunities';
import { talentPage } from '../load';
import { ApplyForm } from './forms';

export const metadata: Metadata = { title: `Opportunities · ${BRAND_NAME}` };

export default function OpportunitiesPage() {
  return talentPage('/talent/opportunities', (_me, token) => (
    <div className="tw-page">
      <header className="dw-hello">
        <p className="dw-slate">Opportunities</p>
        <h1>Apply for free.</h1>
        <p className="dw-sub">Jobs, internships and sponsored seats. Applying never costs money, and you choose what to share.</p>
      </header>
      <Opportunities token={token} />
    </div>
  ));
}

async function Opportunities({ token }: { token: string }) {
  const [list, mine] = await Promise.all([
    api<unknown>('/opportunities', { method: 'GET', token }),
    api<unknown>('/opportunities/applications/me', { method: 'GET', token }),
  ]);
  if (!list.ok) return <Alert>We couldn’t load opportunities just now. {list.message} <a href="/talent/opportunities">Try again</a></Alert>;
  const items = asOpportunityList(list.data);
  const applications = mine.ok ? asApplicationList(mine.data) : [];

  return (
    <>
      {mine.ok ? null : <Alert tone="info">We couldn’t load your applications. {mine.message}</Alert>}
      {applications.length ? <ApplicationHistory applications={applications} opportunities={items} /> : null}
      {items.length ? (
        <div className="dw-courses">
          {items.map((opportunity) => (
            <OpportunityCard key={opportunity.id} opportunity={opportunity} application={latestApplication(applications, opportunity.id)} />
          ))}
        </div>
      ) : (
        <p className="dw-sub">No opportunities are open yet. Check back soon.</p>
      )}
    </>
  );
}

function ApplicationHistory({ applications, opportunities }: { applications: Application[]; opportunities: Opportunity[] }) {
  const titles = Object.fromEntries(opportunities.map((item) => [item.id, item.title]));
  return (
    <section className="dw-card" aria-labelledby="applications-heading">
      <div className="dw-head"><h2 id="applications-heading">Your applications</h2></div>
      <ul className="ui-members">
        {applications.map((application) => (
          <li key={application.id}>
            <span className="ui-member-main">
              <span className="ui-member-email">{titles[application.opportunityId] ?? 'Opportunity'}</span>
              <span className="ui-muted">{APPLICATION_STATUS_LABELS[application.status]}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function OpportunityCard({ opportunity, application }: { opportunity: Opportunity; application?: Application }) {
  const place = [opportunity.remote ? 'Remote' : null, opportunity.lga, opportunity.state].filter(Boolean).join(', ');
  return (
    <article className="dw-course">
      <div className="dw-course-body">
        <p className="dw-slate">{OPPORTUNITY_TYPE_LABELS[opportunity.type]}{opportunity.organization ? ` · ${opportunity.organization.name}` : ''}</p>
        <h3>{opportunity.title}</h3>
        <p>{opportunity.description}</p>
        {opportunity.eligibility ? <p className="dw-meta">Eligibility: {opportunity.eligibility}</p> : null}
        {place ? <p className="dw-meta">{place}</p> : null}
        {opportunity.categories.length ? <ul className="dw-chips">{opportunity.categories.map((category) => <li key={category.id}>{category.name}</li>)}</ul> : null}
        <ApplyForm opportunity={opportunity} application={application} />
      </div>
    </article>
  );
}
