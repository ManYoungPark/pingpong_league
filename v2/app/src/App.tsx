import { useEffect, useState } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { PortalProvider } from './core/PortalContext';
import { MobilePortal } from './views/mobile/MobilePortal';
import { DesktopPortal } from './views/desktop/DesktopPortal';
import { AdminConsole } from './views/admin/AdminConsole';
import { TvScoreboard } from './views/tv/TvScoreboard';

function ResponsiveUserHome() {
  const [isDesktop, setIsDesktop] = useState(() => window.innerWidth >= 1024);

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return isDesktop ? <DesktopPortal /> : <MobilePortal />;
}

export default function App() {
  return (
    <PortalProvider>
      <HashRouter>
        <Routes>
          <Route path="/" element={<ResponsiveUserHome />} />
          <Route path="/mobile" element={<MobilePortal />} />
          <Route path="/desktop" element={<DesktopPortal />} />
          <Route path="/admin" element={<AdminConsole />} />
          <Route path="/tv/:tournamentId" element={<TvScoreboard />} />
        </Routes>
      </HashRouter>
    </PortalProvider>
  );
}
