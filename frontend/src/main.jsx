import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import EmbedPage from './Embed.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/"                        element={<App />} />
        <Route path="/wallet/:address"         element={<App />} />
        <Route path="/compare/:addr1/:addr2"   element={<App />} />
        <Route path="/embed/:address"          element={<EmbedPage />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
