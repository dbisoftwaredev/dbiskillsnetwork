'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export type DbiCertificateData = {
  certificateNumber?: string | null;
  certificateTitle?: string | null;
  recipientName: string;
  courseTitle: string;
  locationLabel?: string | null;
  dateRangeLabel?: string | null;
  issueDate?: string | null;
  issuer?: string | null;
  handle?: string | null;
  bodyLine?: string | null;
  signatoryTitle?: string | null;
};

function formatDisplayDate(value?: string | null): string {
  if (!value) return '—';
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

export function DbiCertificateModal({
  certificate,
  onClose,
  sample = false,
}: {
  certificate: DbiCertificateData;
  onClose: () => void;
  sample?: boolean;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    const verifyPath = certificate.handle ? `/league/${certificate.handle}` : '/explorer';
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://dsn.dbi.edu.ng';
    const targetUrl = `${origin}${verifyPath}`;
    void QRCode.toDataURL(targetUrl, { width: 120, margin: 1, color: { dark: '#10263B', light: '#FFFFFF' } })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [certificate.handle]);

  const heading = certificate.certificateTitle?.trim() || 'Certificate of Attendance';
  const locationText = certificate.locationLabel?.trim();
  const dateRangeText = certificate.dateRangeLabel?.trim();

  return (
    <div className="dbi-cert-backdrop" role="dialog" aria-modal="true" aria-label={`Certificate for ${certificate.recipientName}`}>
      <style>{`
        .dbi-cert-backdrop {
          position: fixed;
          inset: 0;
          z-index: 80;
          background: rgba(11, 28, 44, 0.78);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 1rem;
          overflow-y: auto;
        }
        .dbi-cert-dialog {
          width: min(920px, 100%);
          background: #ffffff;
          border-radius: 14px;
          padding: 1rem 1.25rem 1.25rem;
          box-shadow: 0 28px 70px rgba(0, 0, 0, 0.45);
          display: grid;
          gap: 0.9rem;
        }
        .dbi-cert-bar {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 0.75rem;
          flex-wrap: wrap;
        }
        .dbi-cert-sheet {
          position: relative;
          background: linear-gradient(180deg, #fcfdff 0%, #f5f8fc 100%);
          border: 4px solid #10263b;
          padding: 0.65rem;
          color: #10263b;
          font-family: Georgia, 'Times New Roman', serif;
          overflow: hidden;
        }
        .dbi-cert-inner {
          position: relative;
          border: 1.5px solid #128f8a;
          padding: 2rem 2.25rem 1.65rem;
          text-align: center;
          display: grid;
          gap: 0.65rem;
        }
        .dbi-cert-watermark {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          pointer-events: none;
          opacity: 0.055;
        }
        .dbi-cert-org {
          font-size: clamp(1.55rem, 3.2vw, 2.35rem);
          font-weight: 800;
          letter-spacing: 0.02em;
          color: #10263b;
          margin: 0;
        }
        .dbi-cert-suborg {
          font-family: system-ui, -apple-system, sans-serif;
          font-size: 0.85rem;
          color: #334155;
          margin: 0;
        }
        .dbi-cert-type {
          font-size: clamp(1.2rem, 2.4vw, 1.7rem);
          font-style: italic;
          font-weight: 700;
          color: #10263b;
          margin: 0.35rem 0 0.15rem;
        }
        .dbi-cert-lead {
          font-style: italic;
          font-size: 0.98rem;
          color: #334155;
          margin: 0;
        }
        .dbi-cert-name {
          font-family: system-ui, -apple-system, sans-serif;
          font-size: clamp(1.2rem, 2.5vw, 1.75rem);
          font-weight: 800;
          letter-spacing: 0.04em;
          text-transform: uppercase;
          color: #10263b;
          margin: 0.35rem auto 0.1rem;
          padding-bottom: 0.35rem;
          border-bottom: 1.5px solid #475569;
          width: min(560px, 92%);
        }
        .dbi-cert-course {
          font-size: clamp(1.05rem, 2vw, 1.35rem);
          font-weight: 700;
          font-style: italic;
          color: #10263b;
          margin: 0.15rem 0;
        }
        .dbi-cert-held {
          font-style: italic;
          font-size: 0.95rem;
          color: #1e293b;
          margin: 0;
        }
        .dbi-cert-footer {
          display: grid;
          grid-template-columns: 1fr auto 1fr;
          align-items: end;
          gap: 1rem;
          margin-top: 1.35rem;
          padding-top: 0.5rem;
        }
        .dbi-cert-sig-line {
          border-top: 1.5px dotted #334155;
          padding-top: 0.3rem;
          font-family: system-ui, -apple-system, sans-serif;
          font-size: 0.82rem;
          font-weight: 600;
          color: #1e293b;
        }
        .dbi-cert-sig-script {
          font-family: 'Brush Script MT', Georgia, serif;
          font-style: italic;
          font-size: 1.35rem;
          color: #10263b;
          margin-bottom: 0.15rem;
        }
        .dbi-cert-verify {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.2rem;
          font-family: system-ui, -apple-system, sans-serif;
          font-size: 0.72rem;
          color: #475569;
        }
        .dbi-cert-sample {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          pointer-events: none;
          font-family: system-ui, -apple-system, sans-serif;
          font-size: clamp(3rem, 11vw, 7rem);
          font-weight: 900;
          letter-spacing: 0.2em;
          color: rgba(217, 171, 96, 0.22);
          transform: rotate(-18deg);
          z-index: 2;
        }
        @media print {
          @page { size: landscape; margin: 0.4in; }
          body * { visibility: hidden !important; }
          .dbi-cert-sheet, .dbi-cert-sheet * { visibility: visible !important; }
          .dbi-cert-sheet {
            position: fixed;
            inset: 0;
            width: 100%;
            box-shadow: none;
          }
        }
      `}</style>
      <div className="dbi-cert-dialog">
        <div className="dbi-cert-bar">
          <strong style={{ color: '#10263b' }}>{sample ? 'Sample certificate (course template)' : 'Official DBI Certificate Preview'}</strong>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="pa-btn-secondary pa-btn-sm ui-button ui-button-secondary" onClick={() => window.print()}>
              Print / Save PDF
            </button>
            <button type="button" className="pa-btn-sm ui-button ui-button-primary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <div className="dbi-cert-sheet">
          {sample && <div className="dbi-cert-sample" aria-hidden="true">SAMPLE</div>}
          <div className="dbi-cert-inner">
            <div className="dbi-cert-watermark" aria-hidden="true">
              <svg width="240" height="240" viewBox="0 0 120 120" fill="none">
                <path d="M60 8L104 24V58C104 86 84 106 60 114C36 106 16 86 16 58V24L60 8Z" stroke="#10263b" strokeWidth="5" fill="#128f8a" fillOpacity="0.25" />
                <text x="60" y="68" textAnchor="middle" fontSize="28" fontWeight="800" fill="#10263b">DBI</text>
              </svg>
            </div>

            <h2 className="dbi-cert-org">{certificate.issuer || 'Digital Bridge Institute'}</h2>
            <p className="dbi-cert-suborg">International Centre for Information and Communications Tech. Studies</p>

            <p className="dbi-cert-type">{heading}</p>
            <p className="dbi-cert-lead">This is to certify that</p>
            <p className="dbi-cert-name">{certificate.recipientName}</p>
            <p className="dbi-cert-lead">{certificate.bodyLine?.trim() || 'has attended and completed the course'}</p>
            <p className="dbi-cert-course">{certificate.courseTitle}</p>
            {(locationText || dateRangeText) && (
              <p className="dbi-cert-held">
                {locationText ? `held at ${locationText}` : 'held'}
                {dateRangeText ? `, from ${dateRangeText}` : ''}
              </p>
            )}

            <div className="dbi-cert-footer">
              <div>
                <div className="dbi-cert-sig-script">DBI {certificate.signatoryTitle?.trim() || 'President/CEO'}</div>
                <div className="dbi-cert-sig-line">{certificate.signatoryTitle?.trim() || 'President/CEO'}</div>
              </div>

              <div className="dbi-cert-verify">
                {qrDataUrl && <img src={qrDataUrl} alt="Verification QR" width={72} height={72} style={{ borderRadius: 4 }} />}
                {certificate.certificateNumber && <span>{certificate.certificateNumber}</span>}
              </div>

              <div>
                <div style={{ fontWeight: 600, fontSize: '0.92rem', marginBottom: '0.2rem' }}>
                  {formatDisplayDate(certificate.issueDate)}
                </div>
                <div className="dbi-cert-sig-line">Date</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
