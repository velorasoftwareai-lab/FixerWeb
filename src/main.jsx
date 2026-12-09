import '@fontsource-variable/inter';
import './design-system/tokens.css';
import './design-system/components.css';
import './styles.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.jsx';
import { AppErrorBoundary } from './app/AppChrome.jsx';

createRoot(document.getElementById('root')).render(<AppErrorBoundary><App /></AppErrorBoundary>);
