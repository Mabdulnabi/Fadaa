import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

/* The island page is still the 1.7 page: it owns the window, the sky, the eyes and every mode
 * other than expanded. This mounts beside it rather than replacing it, so the two layouts can
 * both be real — Classic keeps the old expanded panel, Horizon hands it to React. Porting a
 * page therefore never breaks the one next to it. */

const mount = () => {
  const host = document.getElementById('fd-root');
  if (!host) return;
  createRoot(host).render(<App />);
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
else mount();
