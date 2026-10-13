import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { Toaster } from 'sonner';
import App from './App';
// Self-hosted fonts: no third-party font requests during the event.
import '@fontsource/big-shoulders-display/latin-700';
import '@fontsource/big-shoulders-display/latin-800';
import '@fontsource/big-shoulders-display/latin-900';
import '@fontsource/hanken-grotesk/latin-400';
import '@fontsource/hanken-grotesk/latin-500';
import '@fontsource/hanken-grotesk/latin-600';
import '@fontsource/hanken-grotesk/latin-700';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false } },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <App />
        </BrowserRouter>
        <Toaster
          theme="dark"
          position="top-center"
          toastOptions={{ className: 'glass !bg-[#151c36]/95 !text-ink !border-white/10', duration: 4000 }}
        />
      </MotionConfig>
    </QueryClientProvider>
  </StrictMode>,
);
