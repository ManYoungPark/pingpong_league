import { HashRouter, Route, Routes } from 'react-router-dom';
import { PortalProvider } from './core/PortalContext';
import { TournamentBoard } from './views/tournament/TournamentBoard';
import { TournamentBuilder } from './views/builder/TournamentBuilder';
import { ClubLeagueBoard } from './views/club/ClubLeagueBoard';
import { ClubPortalPage } from './views/club/ClubPortalPage';
import { SuperAdminClubsPage } from './views/admin/SuperAdminClubsPage';
import { MobilePortal } from './views/mobile/MobilePortal';
import { DesktopPortal } from './views/desktop/DesktopPortal';
import { AdminConsole } from './views/admin/AdminConsole';
import { TvScoreboard } from './views/tv/TvScoreboard';

export default function App() {
  return (
    <PortalProvider>
      <HashRouter>
        <Routes>
          <Route path="/" element={<TournamentBoard />} />
          <Route path="/create" element={<TournamentBuilder />} />
          <Route path="/clubs" element={<ClubPortalPage />} />
          <Route path="/clubs/apply" element={<ClubPortalPage />} />
          <Route path="/super-admin" element={<SuperAdminClubsPage />} />
          <Route path="/club" element={<ClubLeagueBoard />} />
          <Route path="/club/:clubSlug" element={<ClubLeagueBoard />} />
          <Route path="/mobile" element={<MobilePortal />} />
          <Route path="/desktop" element={<DesktopPortal />} />
          <Route path="/admin" element={<AdminConsole />} />
          <Route path="/tv/:tournamentId" element={<TvScoreboard />} />
        </Routes>
      </HashRouter>
    </PortalProvider>
  );
}
