import { createRoot } from 'react-dom/client';
import { ProductApp } from './product/ProductApp';
const root=document.getElementById('product-root');
if(root)createRoot(root).render(<ProductApp />);
