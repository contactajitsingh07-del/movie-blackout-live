import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Settings2 } from 'lucide-react';
import { env } from '@/lib/env';
import { useAuth } from '@/hooks/useAuth';
import { FullPageSpinner, StatusScreen } from '@/components/ui/status-screen';
import Landing from '@/pages/Landing';
import NotFound from '@/pages/NotFound';

const HostHome = lazy(() => import('@/pages/host/HostHome'));
const NewGame = lazy(() => import('@/pages/host/NewGame'));
const EditGame = lazy(() => import('@/pages/host/EditGame'));
const Lobby = lazy(() => import('@/pages/host/Lobby'));
const Control = lazy(() => import('@/pages/host/Control'));
const Join = lazy(() => import('@/pages/Join'));
const Play = lazy(() => import('@/pages/Play'));
const Results = lazy(() => import('@/pages/Results'));
const Display = lazy(() => import('@/pages/Display'));
const GameInfo = lazy(() => import('@/pages/deck/GameInfo'));
const NewSession = lazy(() => import('@/pages/deck/NewSession'));
const HostSession = lazy(() => import('@/pages/deck/HostSession'));
const PlaySession = lazy(() => import('@/pages/deck/PlaySession'));
const DisplaySession = lazy(() => import('@/pages/deck/DisplaySession'));
const League = lazy(() => import('@/pages/League'));

function RequireHost({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const location = useLocation();
  if (auth.loading) return <FullPageSpinner />;
  if (!auth.isHost) return <Navigate to="/host" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

export default function App() {
  if (!env.configured) {
    return (
      <StatusScreen icon={<Settings2 className="size-7" />} title="Setup needed" tone="error">
        Set <code className="text-ink">VITE_SUPABASE_URL</code> and <code className="text-ink">VITE_SUPABASE_PUBLISHABLE_KEY</code>, then
        rebuild. See the README.
      </StatusScreen>
    );
  }
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/host" element={<HostHome />} />
        <Route path="/host/games/new" element={<RequireHost><NewGame /></RequireHost>} />
        <Route path="/host/games/new/rebus" element={<RequireHost><NewGame key="rebus" gameType="rebus" /></RequireHost>} />
        <Route path="/host/games/:gameId/edit" element={<RequireHost><EditGame /></RequireHost>} />
        <Route path="/host/games/:gameId/lobby" element={<RequireHost><Lobby /></RequireHost>} />
        <Route path="/host/games/:gameId/control" element={<RequireHost><Control /></RequireHost>} />
        <Route path="/join" element={<Join />} />
        <Route path="/join/:code" element={<Join />} />
        <Route path="/play/:gameId" element={<Play />} />
        <Route path="/results/:gameId" element={<Results />} />
        <Route path="/display/:gameId" element={<RequireHost><Display /></RequireHost>} />
        <Route path="/games/:gameId" element={<GameInfo />} />
        <Route path="/host/deck/new/:gameId" element={<RequireHost><NewSession /></RequireHost>} />
        <Route path="/host/deck/:id" element={<RequireHost><HostSession /></RequireHost>} />
        <Route path="/play/deck/:id" element={<PlaySession />} />
        <Route path="/display/deck/:id" element={<RequireHost><DisplaySession /></RequireHost>} />
        <Route path="/league" element={<League />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
