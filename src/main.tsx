import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { RecoverableApp } from './components/RecoverableApp'
import { MathProvider } from './components/mdx/MathBlock'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter
      basename={import.meta.env.BASE_URL}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <MathProvider>
        <RecoverableApp />
      </MathProvider>
    </BrowserRouter>
  </StrictMode>,
)
