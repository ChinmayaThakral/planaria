import { headers } from 'next/headers';
import './globals.css';

export const metadata = {
  title: 'Planaria',
  applicationName: 'Planaria',
  description: 'A local coding agent. You pick the model, it supplies the hands.',
};
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#F5F4ED' }, { media: '(prefers-color-scheme: dark)', color: '#1D1D1D' }],
};

// Sets the saved theme before the first paint, so a dark screen never flashes white.
const THEME = "try{var t=JSON.parse(localStorage.getItem('planaria:settings')).theme;if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}";

export default async function Layout({ children }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME }} /></head>
      <body>{children}</body>
    </html>
  );
}
