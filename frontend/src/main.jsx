import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './App.css'

// Apply saved theme immediately to avoid flash
;(function () {
  const stored = localStorage.getItem('expense_dark_mode')
  const prefersDark = globalThis.matchMedia('(prefers-color-scheme: dark)').matches
  const dark = stored ? stored === 'true' : prefersDark
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
})()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
