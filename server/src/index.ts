import { createApp } from './app.js';

// API_PORT, not the generic PORT: tools that set PORT for the web dev server
// would otherwise make the API take the web app's port.
const port = Number(process.env.API_PORT ?? 3001);

createApp().listen(port, () => {
  console.log(`DropVault server listening on http://localhost:${port}`);
});
