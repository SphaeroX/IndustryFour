import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app.tsx';
import { I18nProvider } from './i18n/i18n.tsx';
import { applyTheme, initialTheme } from './lib/use-theme.ts';
import { SessionProvider } from './session/session.tsx';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/components.css';
import './styles/layout.css';

applyTheme(initialTheme());

const root = document.getElementById('root');
if (!root) throw new Error('Element #root is missing in index.html');

createRoot(root).render(
  <StrictMode>
    <I18nProvider>
      <SessionProvider>
        <App />
      </SessionProvider>
    </I18nProvider>
  </StrictMode>,
);
