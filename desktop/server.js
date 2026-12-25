// The local server inside of the desktop app: the same finished build that the `planaria` command starts. It ends with
// the app, however that ends, because then the line between them is cut. What is being saved gets a moment.
process.on('disconnect', () => { setTimeout(() => process.exit(0), 300); });
await import('./dist/server.js');
