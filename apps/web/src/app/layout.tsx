import type { Metadata } from 'next';
import { Heebo, Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { LanguageProvider } from '@/components/LanguageProvider';
import { AuthProvider } from '@/components/AuthProvider';
import { LiveFeedProvider } from '@/components/LiveFeedProvider';
import { AppShell } from '@/components/AppShell';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const heebo = Heebo({
  subsets: ['hebrew', 'latin'],
  variable: '--font-heebo',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Meridian | Stock Price vs. Analyst Target & Analysis Platform',
  description:
    'Real-time institutional stock price vs. Wall Street analyst consensus spread analysis, multi-factor screening, technical indicators, fundamental health, and deterministic AI synthesis.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      dir="ltr"
      className={`${inter.variable} ${heebo.variable} ${jetbrainsMono.variable}`}
    >
      <body>
        <LanguageProvider>
          <AuthProvider>
            <LiveFeedProvider>
              <AppShell>{children}</AppShell>
            </LiveFeedProvider>
          </AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
