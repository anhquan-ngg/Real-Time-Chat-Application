import ReactDOM from 'react-dom/client';
import { ThemeProvider } from 'next-themes';
import App from './App.jsx';
import './index.css';
import { Toaster } from './components/ui/sonner.jsx';
import { SocketProvider } from '@/Context/SocketContext.jsx';
import { I18nProvider } from '@/lib/i18n.jsx';
import { CallProvider } from '@/Context/CallContext.jsx';
import CallSurface from '@/components/call/CallSurface.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <ThemeProvider attribute="class" defaultTheme="system" enableSystem storageKey="chat-theme" disableTransitionOnChange>
    <I18nProvider>
      <SocketProvider>
        <CallProvider>
          <App />
          <CallSurface />
          <Toaster position="top-right" />
        </CallProvider>
      </SocketProvider>
    </I18nProvider>
  </ThemeProvider>
);
