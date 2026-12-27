import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { VoiceGuardProvider } from '@/services/store';
import App from './App';
import '@/styles/index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <VoiceGuardProvider>
        <App />
      </VoiceGuardProvider>
    </BrowserRouter>
  </StrictMode>
);
