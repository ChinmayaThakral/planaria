// Lets the browser install Planaria as an app with its own window and an icon in the Dock or on the home screen.
export const dynamic = 'force-static';
export default function manifest() {
  return {
    name: 'Planaria', short_name: 'Planaria', description: 'A coding agent. You pick the model, and change it at any moment.', start_url: './', scope: './', display: 'standalone',
    background_color: '#FAF9F5', theme_color: '#F5F4ED', icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }, ...[192, 512].map((n) => ({ src: `icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any' })), { src: 'icon-full-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
  };
}
