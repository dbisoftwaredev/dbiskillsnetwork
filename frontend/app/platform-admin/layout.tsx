import type { ReactNode } from 'react';
import './platform-admin.css';

export const metadata = { title: 'DBI Platform Admin' };

export default function Layout({ children }: { children: ReactNode }) {
  return <div className="pa-shell">{children}</div>;
}
