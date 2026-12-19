import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Mandatory Case A Google Maps Quota & Auth Failure interceptor
const notifyGmpQuota = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = notifyGmpQuota;

const originalConsoleError = console.error;
console.error = (...args: unknown[]) => {
  const joined = args.map((a) => (typeof a === 'string' ? a : String(a ?? ''))).join(' ');
  if (
    joined.includes('OverQuotaMapError') ||
    joined.includes('QuotaExceededError') ||
    joined.includes('OVER_QUERY_LIMIT')
  ) {
    notifyGmpQuota();
  }
  originalConsoleError.apply(console, args);
};

createRoot(document.getElementById('root')!).render(<App />);
