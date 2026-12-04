import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { AppProvider } from '@/context/AppContext';
import { Toaster } from 'sonner';
import './globals.css';

const aptos = localFont({
  src: [
    { path: './fonts/Aptos-Light.ttf', weight: '300', style: 'normal' },
    { path: './fonts/Aptos-Regular.ttf', weight: '400', style: 'normal' },
    { path: './fonts/Aptos-Italic.ttf', weight: '400', style: 'italic' },
    { path: './fonts/Aptos-Bold.ttf', weight: '700', style: 'normal' },
    { path: './fonts/Aptos-BoldItalic.ttf', weight: '700', style: 'italic' },
  ],
  variable: '--font-aptos',
  display: 'swap',
  fallback: ['Aptos', 'Segoe UI', 'system-ui', 'sans-serif'],
});

export const metadata: Metadata = {
  title: 'Global Compliance Passport | Trusted Digital Identity for Startups',
  description:
    'Create a trusted reusable compliance identity for your startup. Process documents with AI extraction, verify credentials, and share securely with banks, investors, and institutions.',
  icons: {
    icon: '/logo.png',
  },
  keywords: [
    'compliance',
    'startup identity',
    'document verification',
    'reusable passport',
    'KYC',
    'GST',
    'PAN',
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${aptos.variable} ${aptos.className} h-full antialiased`}
    >
      <body className={`${aptos.className} min-h-full font-sans antialiased bg-background text-foreground transition-colors duration-300`}>
        <AppProvider>
          {children}
          <Toaster position="top-right" theme="dark" closeButton richColors />
        </AppProvider>
      </body>
    </html>
  );
}
