import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource/rozha-one/400.css'
import '@fontsource/yatra-one/400.css'
import '@fontsource/mukta/400.css'
import '@fontsource/mukta/600.css'
import '@fontsource/mukta/700.css'
import './styles/global.css'
import App from './App'
import { UiProvider } from './components/ui'
import { startMotion } from './lib/motion'

startMotion()
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><UiProvider><App /></UiProvider></React.StrictMode>,
)
