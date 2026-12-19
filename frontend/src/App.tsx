import { Suspense, useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";

import { Palette } from "./components/Palette";
import { Shell } from "./components/Shell";
import { EmptyState, LinkButton, Loading } from "./components/ui";
import { lazyPage } from "./lib/lazy";
import Landing from "./pages/Landing";

const Dashboard = lazyPage(() => import("./pages/Dashboard"));
const Upload = lazyPage(() => import("./pages/Upload"));
const Analysis = lazyPage(() => import("./pages/Analysis"));
const Studio = lazyPage(() => import("./pages/Studio"));
const Compare = lazyPage(() => import("./pages/Compare"));
const Results = lazyPage(() => import("./pages/Results"));
const History = lazyPage(() => import("./pages/History"));

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0); // newer browsers return a promise here, which an effect must not
  }, [pathname]);
  return (
    <>
    <Palette />
    <Suspense fallback={<Loading label="Opening" />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route element={<Shell />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/upload" element={<Upload />} />
          <Route path="/analysis/:imageId" element={<Analysis />} />
          <Route path="/studio/:imageId" element={<Studio />} />
          <Route path="/compare/:jobId" element={<Compare />} />
          <Route path="/results/:jobId" element={<Results />} />
          <Route path="/history" element={<History />} />
          <Route
            path="*"
            element={
              <EmptyState title="There is nothing at this address" action={<LinkButton to="/dashboard">Go to the dashboard</LinkButton>}>
                The link may be old, or the photo may have been deleted.
              </EmptyState>
            }
          />
        </Route>
      </Routes>
    </Suspense>
    </>
  );
}
