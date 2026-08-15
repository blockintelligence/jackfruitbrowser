import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles.css'
import { BrandMark } from '../chrome/BrandMark'
import { bindTheme } from '../theme'

bindTheme()

function NewTab() {
  return (
    <div className="flex h-full flex-col items-center justify-center bg-[#f6f1e4] text-[#1a1612]">
      <div className="mb-6">
        <BrandMark size={112} />
      </div>
      <h1 className="text-3xl font-semibold tracking-tight">Jackfruit</h1>
      <p className="mt-2 max-w-md text-center text-sm leading-relaxed text-[#5c564c]">
        Type an address, or open Jack when you want a hand. Shields stay on so ads and trackers never download.
      </p>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NewTab />
  </StrictMode>
)
