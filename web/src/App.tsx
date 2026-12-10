import { useEffect, useState } from 'react';

export function App() {
  const [status, setStatus] = useState('checking…');

  useEffect(() => {
    fetch('/api/health')
      .then((r) => (r.ok ? 'server ok' : `server error ${r.status}`))
      .catch(() => 'server unreachable')
      .then(setStatus);
  }, []);

  return (
    <main>
      <h1>DropVault Lite</h1>
      <p>{status}</p>
    </main>
  );
}
