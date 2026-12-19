import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./index.css";

import { MotionConfig } from "framer-motion";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import { Crash } from "./components/Crash";
import { installTilt } from "./lib/tilt";

installTilt();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <Crash>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </Crash>
    </MotionConfig>
  </StrictMode>,
);
