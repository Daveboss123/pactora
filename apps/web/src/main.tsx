import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { App } from './app';
import './styles.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (attempt, error) => {
        const status = (error as { status?: number }).status;
        if (status === 429) return attempt < 2;
        if (status && status >= 400 && status < 500) return false;
        return attempt < 1;
      },
      retryDelay: (attempt, error) =>
        (error as { status?: number }).status === 429 ? 4_000 * (attempt + 1) : Math.min(1_000 * 2 ** attempt, 8_000),
      refetchOnWindowFocus: false,
      staleTime: 15_000
    }
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>
);
