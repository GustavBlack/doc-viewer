import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/ibm-plex-sans';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/literata';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/source-serif-4';
import './styles/fonts.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App';
import './styles/app.css';
import './styles/components.css';

performance.mark('dv:boot');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
