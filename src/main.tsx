import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { initTelegram } from './telegram';
import './styles.css';
initTelegram();
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', event => {
  if (event.matches) for (const animation of document.getAnimations()) {
    if (animation.effect?.getComputedTiming().iterations === Infinity) animation.cancel(); else animation.finish();
  }
});
const root=document.getElementById('root');if(!root)throw new Error('Root element missing');
const client=new QueryClient({defaultOptions:{queries:{retry:false,staleTime:15000,refetchOnWindowFocus:true},mutations:{retry:false}}});
createRoot(root).render(<StrictMode><QueryClientProvider client={client}><App/></QueryClientProvider></StrictMode>);
