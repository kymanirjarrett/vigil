import { Suspense } from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import LandingPage from "./components/LandingPage";

/** Build-time render of the public landing page (see scripts/prerender.mjs).
 *  The tree must match what main.jsx hydrates: App wraps its routes in
 *  <Suspense>, which leaves boundary markers in the HTML, so this does too. */
export function render() {
  return renderToString(
    <StaticRouter location="/">
      <Suspense>
        <LandingPage onLogin={() => {}} />
      </Suspense>
    </StaticRouter>,
  );
}
