import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { WebAuthProvider } from './platform/AuthProvider'

const router = createBrowserRouter([{ path: '*', element: <App /> }])
const queryClient = new QueryClient()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <WebAuthProvider><RouterProvider router={router} /></WebAuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
