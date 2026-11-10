import './index.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createHashRouter, RouterProvider } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from '@pos/ui/auth'
import App from './App'
import { desktopAuth } from './platform/auth'

// Data router is required by the shared unsaved-navigation guard.
const router = createHashRouter([{ path: '*', element: <App /> }])
const queries = new QueryClient()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queries}>
      <AuthProvider source={desktopAuth} queries={queries}><RouterProvider router={router} /></AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
