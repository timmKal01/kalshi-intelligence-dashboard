import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Shell } from '@/components/layout/shell';
import { ToastProvider } from '@/components/ui/primitives';

export const metadata: Metadata = {
    title: 'Kalshi Market Intelligence',
    description:
        'A prediction market terminal for the kalshi-market-intelligence Apify Actor: market discovery, probability analytics, public trade activity, order book depth, watchlists and monitoring.',
    applicationName: 'Kalshi Market Intelligence',
    robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="en">
            <body>
                <ToastProvider>
                    <Shell>{children}</Shell>
                </ToastProvider>
            </body>
        </html>
    );
}
