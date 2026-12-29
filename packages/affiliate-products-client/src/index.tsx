import { StandProvider } from '@guardian/stand/StandProvider';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Embed } from './Embed';

const root = document.getElementById('root');

if (!root) {
	throw new Error('Root element not found');
}

createRoot(root).render(
	<StrictMode>
		<StandProvider theme="orange" mode="light" includeGuardianHeadlineFont>
			{/* Composer's panel, which it shows in an iframe. */}
			{window.location.pathname === '/embed' ? <Embed /> : <App />}
		</StandProvider>
	</StrictMode>,
);
