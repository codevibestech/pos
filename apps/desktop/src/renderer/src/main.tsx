import './index.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createHashRouter, RouterProvider } from 'react-router-dom'
import { AuthProvider } from '@pos/ui/auth'
import App from './App'
import { desktopAuth } from './platform/auth'

// Data router is required by the shared unsaved-navigation guard.
const router = createHashRouter([{ path: '*', element: <App /> }])
createRoot(document.getElementById('root')!).render(
  <StrictMode><AuthProvider source={desktopAuth}><RouterProvider router={router} /></AuthProvider></StrictMode>,
)
