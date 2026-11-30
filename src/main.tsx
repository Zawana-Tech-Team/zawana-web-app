import { NotificationOptIn } from './components/notification/NotificationOptIn';
import { BrowserNotificationsProvider } from './context/BrowserNotificationsContext';
import { OperationalActionsProvider } from './context/OperationalActionsContext';
import { MotionConfig } from 'framer-motion';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
// @ts-ignore CSS is loaded by the bundler; TypeScript may not have a CSS declaration.
import './index.css';
// @ts-ignore CSS is loaded by the bundler.
import './styles/workspace.css';
// @ts-ignore CSS is loaded by the bundler.
import './styles/premium.css';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { AppProvider } from './context/AppContext';
import { OperationsProvider } from './context/OperationsContext';
import { LanguageProvider } from './context/LanguageContext';
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user"><BrowserRouter>
      <AuthProvider><BrowserNotificationsProvider><NotificationOptIn/><OperationalActionsProvider>
        <AppProvider>
          <OperationsProvider>
            <LanguageProvider>
              <App />
            </LanguageProvider>
          </OperationsProvider>
        </AppProvider>
      </OperationalActionsProvider></BrowserNotificationsProvider></AuthProvider>
    </BrowserRouter></MotionConfig>
  </StrictMode>
);
