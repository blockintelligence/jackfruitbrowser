import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Chrome } from './Chrome'
import '../styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Chrome />
  </StrictMode>
)
