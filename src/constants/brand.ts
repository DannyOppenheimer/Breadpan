/**
 * Breadpan brand art: the palette and the SVG source for the logo and the
 * loader's bread slices. Everything here is plain data with no imports, so the
 * same source renders in the app (via `SvgXml`) and in
 * `scripts/generate-brand-assets.ts`, which bakes the app icon, splash image
 * and favicon from it.
 */

export const Bread = {
  crustDeep: '#6B3412',
  crustDark: '#8F4A1C',
  crust: '#B8662A',
  crustLight: '#D98B3F',
  golden: '#E9A94B',
  crumb: '#F7E4BC',
  crumbShade: '#EBCB8F',
  ink: '#3B2414',
  flour: '#FBF3E4',
  toast: '#1C130D',
} as const;

/**
 * A slice of bread seen face-on, centred on the origin: a squared-off body
 * with a mushroom-shaped crown that overhangs both sides. About 244 × 238.
 */
export const SLICE_PATH =
  'M -90 -20 L -85 108 Q -84 120 -72 120 L 72 120 Q 84 120 85 108 L 90 -20 ' +
  'C 118 -28 124 -70 102 -93 C 82 -113 42 -119 0 -119 C -42 -119 -82 -113 -102 -93 ' +
  'C -124 -70 -118 -28 -90 -20 Z';

/** Square viewBox that fits one slice with a little room for its outline. */
export const SLICE_VIEWBOX = '-128 -128 256 256';

const crumbGradient = (id: string) => `
  <radialGradient id="${id}" cx="0.42" cy="0.36" r="0.75">
    <stop offset="0" stop-color="#FFF4D6"/>
    <stop offset="0.65" stop-color="${Bread.crumb}"/>
    <stop offset="1" stop-color="${Bread.crumbShade}"/>
  </radialGradient>`;

const crustGradient = (id: string) => `
  <linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${Bread.crustLight}"/>
    <stop offset="0.45" stop-color="${Bread.crust}"/>
    <stop offset="1" stop-color="${Bread.crustDark}"/>
  </linearGradient>`;

/** Air pockets in the crumb, as [cx, cy, rx, ry]. */
const PORES: [number, number, number, number][] = [
  [-54, -62, 6, 4],
  [38, -70, 5, 3.5],
  [-12, -88, 4, 3],
  [62, -30, 4.5, 3],
  [-66, 70, 5, 3.5],
  [52, 84, 6, 4],
  [-8, 96, 4, 3],
  [70, 40, 3.5, 2.5],
];

const pores = (opacity: number) =>
  PORES.map(([cx, cy, rx, ry]) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${Bread.crumbShade}" opacity="${opacity}"/>`).join('');

/** Crust ring and crumb for a face-on slice, drawn at the origin. */
function sliceFace(idPrefix: string) {
  return `
    <path d="${SLICE_PATH}" fill="url(#${idPrefix}crust)"/>
    <path d="${SLICE_PATH}" transform="translate(0 4) scale(0.85)" fill="url(#${idPrefix}crumb)"/>
    ${pores(0.75)}`;
}

/** How much wider than the loader's slice the logo's slice is drawn. */
const LOGO_STRETCH = 1.16;

/**
 * The Breadpan mascot: a thick slice in three-quarter view with a little face.
 * The slice is drawn a touch wider than tall; the face isn't stretched.
 *
 * `background` paints a full-bleed square behind it (for the app icon);
 * otherwise the background is transparent.
 */
export function logoSvg({ background = false, scale = 1 }: { background?: boolean; scale?: number } = {}) {
  // Depth of the slice: copies of the silhouette stepped back toward the
  // upper right build a solid crust side without hand-drawing it.
  const depth = 14;
  const dx = 46;
  const dy = -30;
  const side = Array.from({ length: depth }, (_, k) => {
    const t = (depth - k) / depth;
    const fill = k === 0 ? Bread.crustDeep : Bread.crustDark;
    return `<path d="${SLICE_PATH}" transform="translate(${(dx * t).toFixed(2)} ${(dy * t).toFixed(2)})" fill="${fill}"/>`;
  }).join('');

  const bg = background
    ? `<rect width="512" height="512" fill="url(#bg)"/>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    ${crumbGradient('lcrumb')}
    ${crustGradient('lcrust')}
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F6B54E"/>
      <stop offset="1" stop-color="#D9692A"/>
    </linearGradient>
  </defs>
  ${bg}
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <g transform="translate(232 276) rotate(-7)">
      <g transform="scale(${LOGO_STRETCH} 1)">
        ${side}
        <path d="M -102 -93 C -82 -113 -42 -119 0 -119 C 42 -119 82 -113 102 -93" transform="translate(${dx / 2} ${dy / 2})" fill="none" stroke="${Bread.golden}" stroke-width="7" stroke-linecap="round" opacity="0.55"/>
        ${sliceFace('l')}
      </g>

      <!-- face -->
      <ellipse cx="-44" cy="12" rx="11" ry="13" fill="${Bread.ink}"/>
      <ellipse cx="44" cy="12" rx="11" ry="13" fill="${Bread.ink}"/>
      <circle cx="-40" cy="7" r="4" fill="#FFFFFF"/>
      <circle cx="48" cy="7" r="4" fill="#FFFFFF"/>
      <path d="M -22 40 Q 0 62 22 40" fill="none" stroke="${Bread.ink}" stroke-width="8" stroke-linecap="round"/>
    </g>
  </g>
</svg>`;
}

/** Solid white silhouette of the logo, for Android's themed (monochrome) icon. */
export function logoMonochromeSvg() {
  return logoSvg()
    .replace(/fill="(?!none)[^"]*"/g, 'fill="#FFFFFF"')
    .replace(/stroke="(?!none)[^"]*"/g, 'stroke="#FFFFFF"');
}

/**
 * The cut face of a slice, squeezed into whatever box it's drawn in
 * (`preserveAspectRatio="none"`). The loader shows it nearly edge-on, peeking
 * out of the gap as the loaf comes apart.
 */
export function sliceCutSvg(id: number) {
  const p = `c${id}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-124 -122 248 246" preserveAspectRatio="none">
  <defs>
    ${crumbGradient(`${p}crumb`)}
    ${crustGradient(`${p}crust`)}
  </defs>
  ${sliceFace(p)}
</svg>`;
}

/**
 * Height of the loaf's crust, seen from the side, at `u` (from -1 at the left
 * heel to 1 at the right), in the slice viewBox's units: a gentle dome that
 * rounds down into both heels.
 */
export function loafTop(u: number) {
  const heel = Math.max(0, Math.abs(u) - 0.6) / 0.4;
  return -119 + 30 * u * u + 120 * heel * heel * heel;
}

/** Bottom of the loaf seen from the side, in the slice viewBox's units. */
export const LOAF_BOTTOM = 120;

/**
 * The same slice seen edge-on, as one strip of the whole loaf's side. Each
 * strip's top follows its share of the loaf's dome, so side by side the strips
 * line up into one smooth crust with rounded heels at both ends.
 */
export function sliceEdgeSvg(index: number, count: number) {
  const left = -128;
  const right = 128;
  const steps = 12;
  const u0 = (2 * index) / count - 1;
  const u1 = (2 * (index + 1)) / count - 1;
  const at = (f: number) => `${(left + f * (right - left)).toFixed(1)} ${loafTop(u0 + f * (u1 - u0)).toFixed(1)}`;
  const crust = Array.from({ length: steps + 1 }, (_, k) => at(k / steps));
  const sheen = Array.from({ length: steps + 1 }, (_, k) => {
    const f = k / steps;
    return `${(left + f * (right - left)).toFixed(1)} ${(loafTop(u0 + f * (u1 - u0)) + 14).toFixed(1)}`;
  });
  // The heels round off at the bottom too.
  const r = 40;
  const bottomRight =
    index === count - 1
      ? `L ${right} ${LOAF_BOTTOM - r / 3} Q ${right} ${LOAF_BOTTOM} ${right - r} ${LOAF_BOTTOM}`
      : `L ${right} ${LOAF_BOTTOM}`;
  const bottomLeft =
    index === 0 ? `L ${left + r} ${LOAF_BOTTOM} Q ${left} ${LOAF_BOTTOM} ${left} ${LOAF_BOTTOM - r / 3}` : `L ${left} ${LOAF_BOTTOM}`;
  const d = `M ${crust.join(' L ')} ${bottomRight} ${bottomLeft} Z`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${SLICE_VIEWBOX}" preserveAspectRatio="none">
  <defs>
    <linearGradient id="e${index}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${Bread.golden}"/>
      <stop offset="0.3" stop-color="${Bread.crustLight}"/>
      <stop offset="0.65" stop-color="${Bread.crust}"/>
      <stop offset="1" stop-color="${Bread.crustDark}"/>
    </linearGradient>
    <clipPath id="k${index}"><path d="${d}"/></clipPath>
  </defs>
  <path d="${d}" fill="url(#e${index})"/>
  <path d="M ${sheen.join(' L ')}" fill="none" stroke="#FFE2A6" stroke-width="10" stroke-linecap="round" opacity="0.45"/>
  <rect x="${right - 18}" y="-128" width="18" height="${LOAF_BOTTOM + 128}" fill="${Bread.crustDeep}" opacity="0.22" clip-path="url(#k${index})"/>
</svg>`;
}
