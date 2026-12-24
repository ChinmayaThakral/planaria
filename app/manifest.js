// Lets the browser install Planaria as an app with its own window and Dock icon.
export default function manifest() {
  return {
    name: 'Planaria', short_name: 'Planaria', description: 'A local coding agent. You pick the model.', start_url: '/', display: 'standalone',
    background_color: '#FAF9F5', theme_color: '#F5F4ED', icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
