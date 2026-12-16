import { BRAND_NAME } from '../../../../lib/brand';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Alert, Heading } from '../../../../components/ui';
import { api } from '../../../../lib/api';
import { withOrg } from '../../../../lib/partner';
import { requireSession } from '../../../../lib/session';
import {
  formatNgn, SPONSORSHIP_STATUS_LABELS, statusTone,
  type BillingDocument, type ImpactReport,
} from '../../../../lib/sponsorships';
import { loadOrganizations, PartnerShell, selectOrganization } from '../../workspace';
import { PrintButton, VisibilityToggle } from '../forms';

export const metadata: Metadata = { title: `Sponsorship · ${BRAND_NAME}` };

const dateTime = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default async function SponsorshipDetailPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ org?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const here = withOrg(`/organization/sponsorships/${id}`, query.org);
  const session = await requireSession(here);
  if (session.accountType !== 'ORGANIZATION_REPRESENTATIVE') redirect('/talent');

  const orgs = await loadOrganizations(session);
  const organization = selectOrganization(orgs, query.org);
  const [document, impact] = await Promise.all([
    api<BillingDocument>(`/sponsorships/${id}/invoice`, { method: 'GET', token: session.accessToken }),
    api<ImpactReport>(`/sponsorships/${id}/impact-report`, { method: 'GET', token: session.accessToken }),
  ]);

  return (
    <PartnerShell email={session.email} orgs={orgs} selectedOrgId={organization?.id} section="detail">
      <p className="ui-back pw-print-hide"><a href={withOrg('/organization/sponsorships', organization?.id)}>← My Sponsorships &amp; Invoices</a></p>
      <Heading eyebrow="Sponsorships" title={impact.ok ? impact.data.sponsorName : 'Sponsorship'}>
        {impact.ok ? `${SPONSORSHIP_STATUS_LABELS[impact.data.status] ?? impact.data.status} · ${formatNgn(impact.data.amountNgn)}` : 'Invoice, receipt and privacy-safe impact for this pledge.'}
      </Heading>

      {document.ok ? (
        <BillingDocumentCard document={document.data} />
      ) : (
        <Alert tone={document.status === 401 || document.status === 403 ? 'error' : 'info'}>{document.message}</Alert>
      )}
      {impact.ok ? (
        <ImpactCard report={impact.data} />
      ) : !document.ok || impact.status === 404 ? null : (
        <Alert>{impact.message}</Alert>
      )}
      {impact.ok ? (
        <section className="ui-card pw-print-hide" aria-labelledby="visibility-heading">
          <h2 id="visibility-heading">Sponsor name visibility</h2>
          <VisibilityToggle sponsorshipId={id} enabled={impact.data.sponsorVisibilityEnabled} />
        </section>
      ) : null}
    </PartnerShell>
  );
}

function BillingDocumentCard({ document }: { document: BillingDocument }) {
  const isInvoice = document.documentType === 'INVOICE';
  const title = isInvoice ? 'Invoice' : 'Payment receipt';
  const number = isInvoice ? document.invoiceNumber : document.receiptNumber;

  return (
    <section className={`ui-card pw-document${isInvoice ? ' is-invoice' : ' is-receipt'}`} aria-labelledby="billing-heading">
      <div className="pw-document-head">
        <div>
          <p className="ui-eyebrow">{BRAND_NAME}</p>
          <h2 id="billing-heading">{title}</h2>
        </div>
        <PrintButton />
      </div>
      <dl className="ui-details pw-document-meta">
        {number ? <div><dt>{isInvoice ? 'Invoice number' : 'Receipt number'}</dt><dd>{number}</dd></div> : null}
        <div><dt>Sponsor</dt><dd>{document.sponsorName}</dd></div>
        <div><dt>Amount</dt><dd>{formatNgn(document.amountNgn)}</dd></div>
        <div>
          <dt>Status</dt>
          <dd><span className={`ui-badge ui-badge-${statusTone(document.status)}`}>{SPONSORSHIP_STATUS_LABELS[document.status] ?? document.status}</span></dd>
        </div>
        <div><dt>{isInvoice ? 'Issued' : 'Confirmed'}</dt><dd>{dateTime.format(new Date(isInvoice ? document.issuedAt : (document.confirmedAt ?? document.issuedAt)))}</dd></div>
        {!isInvoice && document.paymentReference ? <div><dt>Payment reference</dt><dd>{document.paymentReference}</dd></div> : null}
      </dl>
      {isInvoice && document.paymentInstructions ? (
        <p className="pw-pay-instructions">{document.paymentInstructions}</p>
      ) : null}
    </section>
  );
}

function ImpactCard({ report }: { report: ImpactReport }) {
  const metrics = report.metrics ?? { enrolledCount: null, completedCount: null, ageBandBreakdown: {} };
  const bands = Object.entries(metrics.ageBandBreakdown ?? {}).filter(([, count]) => count != null);
  const hasFigures = metrics.enrolledCount != null || metrics.completedCount != null || bands.length > 0;

  return (
    <section className="ui-card pw-print-hide" aria-labelledby="impact-heading">
      <h2 id="impact-heading">Sponsorship impact</h2>
      <p className="ui-muted">Only aggregate figures returned by the API are shown. Small groups are omitted for privacy.</p>
      {report.programs.length ? <p>Programmes: {report.programs.map((program) => program.title).join(', ')}</p> : null}
      {report.targetState ? <p>Target location: {[report.targetState, report.targetLga].filter(Boolean).join(', ')}</p> : null}
      {report.targetBeneficiaries != null ? <p>Intended beneficiaries: {report.targetBeneficiaries}</p> : null}
      {hasFigures ? (
        <dl className="ui-details">
          {metrics.enrolledCount != null ? <div><dt>Enrolled</dt><dd>{metrics.enrolledCount}</dd></div> : null}
          {metrics.completedCount != null ? <div><dt>Completed</dt><dd>{metrics.completedCount}</dd></div> : null}
          {bands.length ? (
            <div>
              <dt>Age bands</dt>
              <dd>{bands.map(([band, count]) => `${band}: ${count}`).join(' · ')}</dd>
            </div>
          ) : null}
        </dl>
      ) : (
        <p>Impact figures appear once enough candidates are enrolled for a privacy-safe report.</p>
      )}
    </section>
  );
}
