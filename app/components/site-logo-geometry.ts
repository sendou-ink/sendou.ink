import generated from "./site-logo.generated.json";
import type { WaveLogoGeometry } from "./wave-logo-types";

/**
 * The wave logo as the site draws it itself (the logo of small sizes), built ahead by the logo generator (a script
 * outside this repo), so that no page has to carry the code and the font outlines it is built with.
 */
export const SITE_LOGO_GEOMETRY = generated as WaveLogoGeometry;
