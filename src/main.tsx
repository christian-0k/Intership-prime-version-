import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (import.meta.env.DEV && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker
    .getRegistrations()
    .then(async (regs) => {
      const devRegs = regs.filter((r) => r.active?.scriptURL?.includes('dev-sw.js') || r.installing?.scriptURL?.includes('dev-sw.js'));
      if (devRegs.length > 0) {
        await Promise.all(devRegs.map((r) => r.unregister()));
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.filter((k) => k.includes('visited-app-modules')).map((k) => caches.delete(k)));
        }
        window.location.reload();
      }
    })
    .catch(() => {
      // Ignore SW cleanup errors in restricted browser contexts
    });
}

createRoot(document.getElementById('root')!).render(<App />);
