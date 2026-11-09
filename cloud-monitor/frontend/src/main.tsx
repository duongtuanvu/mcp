import React from 'react';
import {createRoot} from 'react-dom/client';
import {useMobileViewport} from './useMobileViewport';
import MonitorView from './ReactViews.jsx';

// React owns authentication, conversation state, settings and viewer events.
// The previous imperative controller is no longer imported or executed.
function App(){
 useMobileViewport();
 return <MonitorView/>;
}
const root=document.getElementById('root');
if(!root)throw new Error('LinSuMi React mount missing');
createRoot(root).render(<App/>);
