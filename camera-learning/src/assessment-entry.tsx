import { createRoot } from 'react-dom/client';
import { AssessmentPanel } from './assessment/AssessmentPanel';
const root=document.getElementById('assessment-root');
if(root)createRoot(root).render(<AssessmentPanel />);
