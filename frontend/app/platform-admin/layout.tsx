import type { ReactNode } from 'react';
import './platform-admin.css';

import { BRAND_NAME } from '../../lib/brand';

export const metadata = { title: `DBI Platform Admin · ${BRAND_NAME}` };

export default function Layout({ children }: { children: ReactNode }) {
  return <div className="pa-shell">{children}</div>;
}
