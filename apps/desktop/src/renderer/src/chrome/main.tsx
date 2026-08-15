import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Chrome } from './Chrome'
import '../styles.css'
import { bindTheme } from '../theme'

bindTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Chrome />
  </StrictMode>
)
