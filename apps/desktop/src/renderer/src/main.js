import { jsx as _jsx } from "react/jsx-runtime";
import "./index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter, RouterProvider } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@pos/ui/auth";
import App from "./App";
import { desktopAuth } from "./platform/auth";
// Data router is required by the shared unsaved-navigation guard.
const router = createHashRouter([{ path: "*", element: _jsx(App, {}) }]);
const queries = new QueryClient();
createRoot(document.getElementById("root")).render(
  _jsx(StrictMode, {
    children: _jsx(QueryClientProvider, {
      client: queries,
      children: _jsx(AuthProvider, {
        source: desktopAuth,
        queries: queries,
        children: _jsx(RouterProvider, { router: router }),
      }),
    }),
  }),
);
