import { BRAND_NAME } from '../lib/brand';
import type { Metadata } from 'next';
import { Geist_Mono, Inter, Inter_Tight, Outfit } from 'next/font/google';
import './globals.css';
import './ui.css';
import './home.css';

// Self-hosted at build time by next/font: visitors' browsers never call Google.
const sans = Outfit({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
// Landing page type, matched to learn.dbi.edu.ng: Inter Tight for titles and headings, Inter for body copy.
const title = Inter_Tight({ subsets: ['latin'], variable: '--font-title', display: 'swap' });
const body = Inter({ subsets: ['latin'], variable: '--font-body', display: 'swap' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });

export const metadata: Metadata = {
  title: BRAND_NAME,
  description: 'The talent hub for Africa’s digital generation. Prove your skills, close the gaps and get hired on evidence.',
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={`${sans.variable} ${title.variable} ${body.variable} ${mono.variable}`}><body>{children}</body></html>;
}
