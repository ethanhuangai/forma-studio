import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, Instrument_Sans, Newsreader } from 'next/font/google';
import './globals.css';
import './motion.css';

// Type pairing: Newsreader (editorial serif) for the wordmark, headings and the empty state,
// Instrument Sans (quiet grotesk) for the interface and messages, IBM Plex Mono for code.
const serif = Newsreader({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  variable: '--font-serif',
  display: 'swap',
});

const sans = Instrument_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Forma Studio',
  description: 'A quiet local chat workspace that runs on your own Gemini API key.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0f1115',
};

// Applies saved theme and font size before first paint, so there is no flash.
const bootScript = `(function(){try{var s=JSON.parse(localStorage.getItem('forma-studio:settings:v1')||'{}');var t=s.theme==='light'?'light':'dark';document.documentElement.setAttribute('data-theme',t);var f=Number(s.fontSize);if(f>=13&&f<=19){document.documentElement.style.setProperty('--base-font-size',f+'px');}}catch(e){document.documentElement.setAttribute('data-theme','dark');}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${serif.variable} ${sans.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
