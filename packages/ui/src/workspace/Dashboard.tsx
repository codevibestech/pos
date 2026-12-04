import { WorkspaceTitle } from "../components/WorkspaceHeader.tsx";
export default function DashboardView() {
  return (
    <div className="min-h-dvh bg-bg px-6 py-8 text-ink-body">
      <WorkspaceTitle className="font-display text-2xl font-bold tracking-tight text-ink">Dashboard</WorkspaceTitle>
      <p className="mt-1.5 text-sm text-ink-muted">Nothing here yet — the POS screens land next.</p>
    </div>
  )
}
