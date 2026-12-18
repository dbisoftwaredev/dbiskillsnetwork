'use client';

import { useEffect, useRef, useState } from 'react';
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
  signatoryName?: string | null;
  signatoryTitle?: string | null;
};

const CANVAS_W = 1123;
const CANVAS_H = 794;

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

function recipientFontSize(name: string): number {
  const len = name.trim().length;
  if (len <= 24) return 44;
  if (len <= 34) return 38;
  if (len <= 44) return 32;
  return 28;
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
  const [scale, setScale] = useState<number>(0.78);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    const verifyPath = certificate.handle ? `/league/${certificate.handle}` : '/explorer';
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://dsn.dbi.edu.ng';
    const targetUrl = `${origin}${verifyPath}`;
    void QRCode.toDataURL(targetUrl, { width: 140, margin: 1, color: { dark: '#071a40', light: '#FFFFFF' } })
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

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const avail = el.clientWidth;
      if (avail > 0) setScale(Math.min(1, avail / CANVAS_W));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const heading = certificate.certificateTitle?.trim() || 'Certificate of Attendance';
  const bodyLine = certificate.bodyLine?.trim() || 'has successfully attended and completed the course';
  const locationText = certificate.locationLabel?.trim();
  const dateRangeText = certificate.dateRangeLabel?.trim();
  const signatoryTitle = certificate.signatoryTitle?.trim() || 'President/CEO';
  const signatoryName = certificate.signatoryName?.trim() || 'Digital Bridge Institute';
  const nameSize = recipientFontSize(certificate.recipientName);

  return (
    <div className="dbi-cert-backdrop" role="dialog" aria-modal="true" aria-label={`Certificate for ${certificate.recipientName}`}>
      <style>{`
        @font-face { font-family: "UnifrakturCook"; font-weight: 700; src: url(/certificates/fonts/unifrakturcook-latin-700-normal.woff2) format("woff2"); font-display: swap; }
        @font-face { font-family: "Playfair Display"; font-weight: 700; font-style: italic; src: url(/certificates/fonts/playfair-display-latin-700-italic.woff2) format("woff2"); font-display: swap; }
        @font-face { font-family: "Open Sans"; font-weight: 400; src: url(/certificates/fonts/open-sans-latin-400-normal.woff2) format("woff2"); font-display: swap; }
        @font-face { font-family: "Open Sans"; font-weight: 600; src: url(/certificates/fonts/open-sans-latin-600-normal.woff2) format("woff2"); font-display: swap; }
        @font-face { font-family: "Open Sans"; font-weight: 700; src: url(/certificates/fonts/open-sans-latin-700-normal.woff2) format("woff2"); font-display: swap; }

        .dbi-cert-backdrop {
          position: fixed;
          inset: 0;
          z-index: 80;
          background: rgba(7, 26, 64, 0.8);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 1rem;
          overflow-y: auto;
        }
        .dbi-cert-dialog {
          width: min(980px, 100%);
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
        .dbi-cert-stage {
          width: 100%;
          display: flex;
          justify-content: center;
          overflow: hidden;
          background: #eef2f8;
          border-radius: 10px;
          padding: 0.5rem;
        }
        .dbi-cert-scale-box {
          position: relative;
          overflow: hidden;
          box-shadow: 0 10px 30px rgba(7, 26, 64, 0.18);
          background: #ffffff;
        }
        .dbi-cert-canvas {
          width: ${CANVAS_W}px;
          height: ${CANVAS_H}px;
          font-family: "Open Sans", Arial, sans-serif;
          color: #0b1f4d;
          background: #ffffff;
          position: relative;
          overflow: hidden;
          transform-origin: top left;
          text-align: center;
        }
        .dbi-cert-canvas * { box-sizing: border-box; }
        .dbi-cert-frame { position: absolute; inset: 14px; border: 2px solid #0b3a8c; pointer-events: none; }
        .dbi-cert-frame2 { position: absolute; inset: 22px; border: 1px solid #c9a227; pointer-events: none; }
        .dbi-cert-c1, .dbi-cert-c2 { position: absolute; background: linear-gradient(135deg, #071a40, #0b3a8c); pointer-events: none; }
        .dbi-cert-c1 { top: 0; left: 0; width: 170px; height: 170px; clip-path: polygon(0 0, 100% 0, 0 100%); }
        .dbi-cert-c1b { position: absolute; top: 0; left: 0; width: 230px; height: 230px; clip-path: polygon(170px 0, 205px 0, 0 205px, 0 170px); background: #1f6fd6; pointer-events: none; }
        .dbi-cert-c2 { bottom: 0; right: 0; width: 170px; height: 170px; clip-path: polygon(100% 0, 100% 100%, 0 100%); }
        .dbi-cert-c2b { position: absolute; bottom: 0; right: 0; width: 230px; height: 230px; clip-path: polygon(100% calc(100% - 170px), 100% calc(100% - 205px), calc(100% - 205px) 100%, calc(100% - 170px) 100%); background: #1f6fd6; pointer-events: none; }

        .dbi-cert-org { position: absolute; top: 34px; left: 270px; right: 270px; height: 64px; display: flex; align-items: center; justify-content: space-between; }
        .dbi-cert-org img { max-height: 62px; width: auto; object-fit: contain; }

        .dbi-cert-canvas .dbi-cert-h1 { position: absolute; top: 104px; left: 0; right: 0; margin: 0; text-align: center; font-family: "UnifrakturCook", Georgia, serif; font-size: 60px; font-weight: 700; color: #0b3a8c; line-height: 1; }
        .dbi-cert-inst { position: absolute; top: 172px; left: 0; right: 0; text-align: center; font-size: 13px; font-weight: 600; color: #1d2b4f; }
        .dbi-cert-of { position: absolute; top: 206px; left: 0; right: 0; display: flex; align-items: center; justify-content: center; gap: 18px; font-family: "Playfair Display", Georgia, serif; font-style: italic; font-size: 34px; font-weight: 700; color: #0b3a8c; }
        .dbi-cert-of i { display: block; width: 90px; height: 1.5px; background: #0b3a8c; }
        .dbi-cert-lead { position: absolute; top: 262px; left: 0; right: 0; text-align: center; font-size: 16px; color: #3b4a6b; }
        .dbi-cert-name { position: absolute; top: 288px; left: 90px; right: 90px; text-align: center; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; color: #071a40; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.2; }
        .dbi-cert-rule { position: absolute; top: 350px; left: 0; right: 0; display: flex; align-items: center; justify-content: center; gap: 8px; }
        .dbi-cert-rule i { display: block; width: 150px; height: 1.5px; background: #0b3a8c; }
        .dbi-cert-rule b { display: block; width: 6px; height: 6px; border-radius: 50%; background: #c9a227; }
        .dbi-cert-body { position: absolute; top: 368px; left: 150px; right: 150px; text-align: center; font-size: 16px; line-height: 1.55; color: #1d2b4f; }
        .dbi-cert-course { font-size: 30px; font-weight: 700; color: #0b3a8c; margin: 4px 0; line-height: 1.22; }

        .dbi-cert-foot { position: absolute; left: 150px; right: 150px; top: 540px; display: flex; justify-content: space-between; align-items: flex-end; font-size: 14px; color: #1d2b4f; }
        .dbi-cert-sig { width: 240px; text-align: center; border-top: 1.5px solid #0b3a8c; padding-top: 6px; line-height: 1.4; }
        .dbi-cert-sig b { display: block; font-size: 16px; color: #0b3a8c; font-weight: 700; }
        .dbi-cert-qr-wrap { display: flex; flex-direction: column; align-items: center; }
        .dbi-cert-qr { width: 70px; height: 70px; display: flex; align-items: center; justify-content: center; }
        .dbi-cert-qr img { width: 70px; height: 70px; display: block; }
        .dbi-cert-cid { font-size: 10px; color: #6f86b5; text-align: center; margin-top: 4px; font-weight: 600; }

        .dbi-cert-tech { position: absolute; left: 170px; right: 170px; bottom: 44px; }
        .dbi-cert-tl { display: flex; align-items: center; justify-content: center; gap: 14px; font-size: 12px; letter-spacing: 3px; text-transform: uppercase; color: #3b4a6b; margin-bottom: 14px; font-weight: 600; }
        .dbi-cert-tl i { display: block; flex: 1; height: 1px; background: rgba(11, 58, 140, 0.53); }
        .dbi-cert-tr { display: flex; align-items: center; justify-content: space-between; height: 40px; }
        .dbi-cert-tr img { max-height: 36px; max-width: 110px; width: auto; object-fit: contain; }

        .dbi-cert-sample {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          pointer-events: none;
          font-family: "Open Sans", system-ui, sans-serif;
          font-size: 130px;
          font-weight: 800;
          letter-spacing: 0.22em;
          color: rgba(201, 162, 39, 0.18);
          transform: rotate(-18deg);
          z-index: 5;
        }

        @media print {
          @page { size: A4 landscape; margin: 0; }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            width: 297mm !important;
            height: 210mm !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          body * { visibility: hidden !important; }
          .dbi-cert-canvas, .dbi-cert-canvas * { visibility: visible !important; }
          .dbi-cert-canvas {
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            width: ${CANVAS_W}px !important;
            height: ${CANVAS_H}px !important;
            transform: none !important;
            box-shadow: none !important;
          }
        }
      `}</style>
      <div className="dbi-cert-dialog">
        <div className="dbi-cert-bar">
          <strong style={{ color: '#071a40' }}>
            {sample ? 'Sample certificate (course template)' : 'Official DBI Certificate Preview'}
          </strong>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="pa-btn-secondary pa-btn-sm ui-button ui-button-secondary" onClick={() => window.print()}>
              Print / Save PDF
            </button>
            <button type="button" className="pa-btn-sm ui-button ui-button-primary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <div className="dbi-cert-stage" ref={stageRef}>
          <div
            className="dbi-cert-scale-box"
            style={{ width: Math.round(CANVAS_W * scale), height: Math.round(CANVAS_H * scale) }}
          >
            <div className="dbi-cert-canvas" style={{ transform: `scale(${scale})` }}>
              <div className="dbi-cert-frame" />
              <div className="dbi-cert-frame2" />
              <div className="dbi-cert-c1" />
              <div className="dbi-cert-c1b" />
              <div className="dbi-cert-c2" />
              <div className="dbi-cert-c2b" />
              {sample && <div className="dbi-cert-sample" aria-hidden="true">SAMPLE</div>}

              <div className="dbi-cert-org">
                <img src="/certificates/logos/dbi_international_centre_ict_studies.png" alt="Digital Bridge Institute" />
                <img src="/certificates/logos/digital_stem_league.png" alt="Digital STEM League" />
                <img src="/certificates/logos/binriva_life.png" alt="BiniRiva Life" />
              </div>

              <h1 className="dbi-cert-h1">{certificate.issuer || 'Digital Bridge Institute'}</h1>
              <div className="dbi-cert-inst">International Centre for Information and Communications Tech. Studies</div>
              <div className="dbi-cert-of">
                <i />
                {heading}
                <i />
              </div>
              <div className="dbi-cert-lead">This is to certify that</div>
              <div className="dbi-cert-name" style={{ fontSize: `${nameSize}px` }}>
                {certificate.recipientName}
              </div>
              <div className="dbi-cert-rule">
                <i />
                <b />
                <b />
                <b />
                <i />
              </div>
              <div className="dbi-cert-body">
                {bodyLine}
                <div className="dbi-cert-course">{certificate.courseTitle}</div>
                {(locationText || dateRangeText) && (
                  <div>
                    {locationText ? `held at ${locationText}` : ''}
                    {locationText && dateRangeText ? <br /> : null}
                    {dateRangeText ? `from ${dateRangeText}` : ''}
                  </div>
                )}
              </div>

              <div className="dbi-cert-foot">
                <div className="dbi-cert-sig">
                  <b>{signatoryName}</b>
                  {signatoryTitle}
                </div>
                <div className="dbi-cert-qr-wrap">
                  <div className="dbi-cert-qr">
                    {qrDataUrl && <img src={qrDataUrl} alt="Verification QR" width={70} height={70} />}
                  </div>
                  {certificate.certificateNumber && <div className="dbi-cert-cid">{certificate.certificateNumber}</div>}
                </div>
                <div className="dbi-cert-sig">
                  <b>{formatDisplayDate(certificate.issueDate)}</b>
                  Date of Issue
                </div>
              </div>

              <div className="dbi-cert-tech">
                <div className="dbi-cert-tl">
                  <i />
                  Technologies used in this training
                  <i />
                </div>
                <div className="dbi-cert-tr">
                  <img src="/certificates/logos/tech/microsoft.png" alt="Microsoft" />
                  <img src="/certificates/logos/tech/cisco.png" alt="Cisco" />
                  <img src="/certificates/logos/tech/comptia.png" alt="CompTIA" />
                  <img src="/certificates/logos/tech/google.png" alt="Google" />
                  <img src="/certificates/logos/tech/apple.png" alt="Apple" />
                  <img src="/certificates/logos/tech/dell.png" alt="Dell" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
