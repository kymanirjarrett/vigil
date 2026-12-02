import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import LandingPage from "./components/LandingPage";

/** Build-time render of the public landing page (see scripts/prerender.mjs). */
export function render() {
  return renderToString(
    <StaticRouter location="/">
      <LandingPage onLogin={() => {}} />
    </StaticRouter>,
  );
}
