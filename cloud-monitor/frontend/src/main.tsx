import React from 'react';
import {createRoot} from 'react-dom/client';
import {useMobileViewport} from './useMobileViewport';
import MonitorView from './ReactViews.jsx';

// No legacy ui-v4-live.mjs controller is loaded. React owns the page tree,
// session/authentication flows, chat, settings, WS viewer and job lifecycle.
function App(){
 useMobileViewport();
 return <MonitorView/>;
}
const root=document.getElementById('root');
if(!root)throw new Error('LinSuMi React mount missing');
createRoot(root).render(<App/>);
