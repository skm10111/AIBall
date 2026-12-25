import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// Note: no <StrictMode>: the preview canvas is transferred to a worker (transferControlToOffscreen),
// which can only happen once per canvas element.
createRoot(document.getElementById('root')!).render(<App />);
