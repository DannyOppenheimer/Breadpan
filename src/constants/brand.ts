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
  butter: '#F9D865',
  butterLight: '#FFF3B0',
  butterShade: '#E7B53A',
  ink: '#3B2414',
  blush: '#F0875A',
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

/**
 * The Breadpan mascot: a thick slice in three-quarter view with a pat of
 * butter melting on its crown and a little face.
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
    ? `<rect width="512" height="512" fill="url(#bg)"/>
       <circle cx="256" cy="230" r="190" fill="#FFE7B0" opacity="0.35"/>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    ${crumbGradient('lcrumb')}
    ${crustGradient('lcrust')}
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F6B54E"/>
      <stop offset="1" stop-color="#D9692A"/>
    </linearGradient>
    <linearGradient id="butter" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${Bread.butterLight}"/>
      <stop offset="1" stop-color="${Bread.butter}"/>
    </linearGradient>
  </defs>
  ${bg}
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <ellipse cx="262" cy="420" rx="150" ry="18" fill="${Bread.ink}" opacity="${background ? 0.22 : 0.14}"/>
    <g transform="translate(236 282) rotate(-7)">
      ${side}
      <path d="M -102 -93 C -82 -113 -42 -119 0 -119 C 42 -119 82 -113 102 -93" transform="translate(${dx / 2} ${dy / 2})" fill="none" stroke="${Bread.golden}" stroke-width="7" stroke-linecap="round" opacity="0.55"/>
      ${sliceFace('l')}

      <!-- butter pat melting over the crown -->
      <g transform="translate(26 -128) rotate(-6)">
        <path d="M -40 -6 L 30 -16 L 52 0 L -18 12 Z" fill="${Bread.butterShade}"/>
        <path d="M -40 -6 L -18 12 L 52 0 L 52 10 L -18 22 L -40 4 Z" fill="${Bread.butterShade}"/>
        <path d="M -40 -6 L 30 -16 L 52 0 L -18 12 Z" fill="url(#butter)"/>
        <path d="M -18 12 C -20 26 -14 34 -8 30 C -4 27 -6 18 -2 14 Z" fill="${Bread.butter}"/>
        <path d="M -26 -4 L 20 -11" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity="0.7"/>
      </g>

      <!-- face -->
      <ellipse cx="-64" cy="40" rx="15" ry="9" fill="${Bread.blush}" opacity="0.5"/>
      <ellipse cx="64" cy="40" rx="15" ry="9" fill="${Bread.blush}" opacity="0.5"/>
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
    .replace(/stroke="(?!none)[^"]*"/g, 'stroke="#FFFFFF"')
    .replace(/<ellipse cx="262" cy="420"[^>]*\/>/, '');
}

/** One buttered slice, face-on, for the loader. */
export function butteredSliceSvg(id: number) {
  const p = `s${id}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${SLICE_VIEWBOX}">
  <defs>
    ${crumbGradient(`${p}crumb`)}
    ${crustGradient(`${p}crust`)}
  </defs>
  ${sliceFace(p)}
  <g transform="translate(0 6) scale(0.86)">
  <path d="M -62 -58 C -40 -84 26 -88 56 -66 C 76 -50 64 -24 70 2 C 76 34 66 70 34 78 C 6 86 -22 72 -46 78 C -70 84 -78 56 -70 30 C -64 8 -82 -32 -62 -58 Z" fill="${Bread.butter}" opacity="0.92"/>
  <path d="M -44 -44 C -24 -62 18 -64 40 -50" fill="none" stroke="${Bread.butterLight}" stroke-width="9" stroke-linecap="round"/>
  <path d="M 44 10 C 48 28 44 46 30 56" fill="none" stroke="${Bread.butterShade}" stroke-width="6" stroke-linecap="round" opacity="0.6"/>
  <path d="M -40 30 C -30 36 -18 36 -10 32" fill="none" stroke="${Bread.butterLight}" stroke-width="6" stroke-linecap="round" opacity="0.9"/>
  </g>
</svg>`;
}

/**
 * The same slice seen edge-on, as one strip of the whole loaf's side. Each
 * strip's top follows its share of the loaf's dome, so side by side the strips
 * line up into one smooth crust with rounded heels at both ends.
 */
export function sliceEdgeSvg(index: number, count: number) {
  // Height of the loaf's top at u, where u runs from -1 (left heel) to 1 (right heel).
  const top = (u: number) => {
    const heel = Math.max(0, Math.abs(u) - 0.7) / 0.3;
    return -119 + 26 * u * u + 110 * heel * heel;
  };
  const left = -128;
  const right = 128;
  const bottom = 120;
  const steps = 12;
  const u0 = (2 * index) / count - 1;
  const u1 = (2 * (index + 1)) / count - 1;
  const crust = Array.from({ length: steps + 1 }, (_, k) => {
    const f = k / steps;
    return `${(left + f * (right - left)).toFixed(1)} ${top(u0 + f * (u1 - u0)).toFixed(1)}`;
  });
  const d = `M ${crust.join(' L ')} L ${right} ${bottom} L ${left} ${bottom} Z`;
  const seamTop = top(u1);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${SLICE_VIEWBOX}" preserveAspectRatio="none">
  <defs>
    <linearGradient id="e${index}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${Bread.golden}"/>
      <stop offset="0.3" stop-color="${Bread.crustLight}"/>
      <stop offset="0.6" stop-color="${Bread.crust}"/>
      <stop offset="1" stop-color="${Bread.crustDark}"/>
    </linearGradient>
  </defs>
  <path d="${d}" fill="url(#e${index})"/>
  ${index === count - 1 ? '' : `<line x1="${right - 10}" y1="${seamTop + 8}" x2="${right - 10}" y2="${bottom}" stroke="${Bread.crustDeep}" stroke-width="20" opacity="0.3"/>`}
</svg>`;
}
