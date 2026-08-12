import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App';
import './styles.css';

const container = document.getElementById('root');

// React 18 root API. StrictMode is deliberate: it double-invokes effects in
// development, which is exactly what catches a webcam stream or animation frame
// that was not torn down properly.
createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
);
