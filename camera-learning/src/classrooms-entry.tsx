import { createRoot } from 'react-dom/client';
import ClassroomApp from './ClassroomApp';
const root=document.getElementById('classrooms-root');
if(root)createRoot(root).render(<ClassroomApp />);
