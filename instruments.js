import { coin } from './coin.js'
// Hand-drawn controls on the same 24-unit grid as the navigation.
const drawings = {
  upload:
    '<path d="M19.5 13.5v5a2 2 0 0 1-2 2H4.5a2 2 0 0 1-2-2v-12a2 2 0 0 1 2-2h8M3 17l6-6 4.5 4.5 2-2 4 4"/><circle cx="7.5" cy="8.5" r="1" fill="currentColor" stroke="none"/><path class="liftPin" stroke="#ff884a" d="M18.5 10V2m-4 4h8"/>',
  public:
    '<g class="entryGate"><path d="M2 7V3h6M2 17v4h6M22 7V3h-6M22 17v4h-6"/><path class="gateArrow" d="M4 12h15m-5-5 5 5-5 5"/></g>',
  invite:
    '<path d="M2 10V5h20v5a2 2 0 0 0 0 4v5H2v-5a2 2 0 0 0 0-4Z"/><path stroke-dasharray="1 3" d="M16 6v13"/><path class="ticketCheck" d="m6 12 2 2 4-4"/>',
  holders:
    '<path d="M2 10l10-5 10 5-10 5Z" class="liftPin"/><path d="m2 14 10 5 10-5m-20 4 10 5 10-5"/><use href="#mark" x="9" y="6.8" width="6" height="6" stroke="none"/>',
  share:
    '<path d="M2 12h6l6-6h7m-13 6 6 6h7"/><path class="branch" d="M18 3l3 3-3 3m0 6 3 3-3 3"/>',
  goal: '<path d="M3 4v16h18"/><path class="chartStroke" d="M6 15l4-5 4 2 7-9m-6 0h6v6"/>',
  cap: '<path d="M3 5h18M6 10h12M6 14h12M6 18h12"/><path class="liftPin" d="M12 21V8m-2 2 2-2 2 2"/>',
  zero: '<circle cx="12" cy="12" r="9"/><path class="chartStroke" d="M5.5 18.5l13-13"/>',
  burn: '<path d="M9 3h6m-9 4h12M4 11h16"/><path class="shards" d="M6 15h3m4 0h5m-10 4h1m4 2h1m3-3h1"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M12 14v3"/><path class="bolt" d="M7 10V7a5 5 0 1 1 10 0v3"/>',
  vault:
    '<path d="M2 3h19v18H2Z M5 3v18m17-13v2m0 4v2"/><g class="wheel"><circle cx="13" cy="12" r="4"/><path d="M13 6v3m0 6v3m-6-6h3m6 0h3"/></g>',
  buy: '<path d="M4 18 18 4M6 4h12v12"/>',
  sell: '<path d="M20 6 6 20m0-12v12h12"/>',
  candles:
    '<path d="M6 5v5m0 7v4m6-19v4m0 8v5m6-15v6m0 5v5"/><path d="M4 10h4v7H4zm6-4h4v8h-4zm6 4h4v5h-4z"/>',
  expand: '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
}
export function dialIcon(name, size = 18) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" class="dialIcon" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${drawings[name]}</svg>`
}

// Inline vectors keep the user's thumbnail local and the rim sharp at every size.
export function tokenSeal(image = '', kind = 'coin') {
  if (kind === 'coin')
    return (
      image ||
      `<svg viewBox="0 0 344 198" aria-hidden="true" class="mintCoin">${coin(172, 78, 1.27)}</svg>`
    )
  const id = 'orbit-' + kind
  const ref = (k) => 'url(#' + id + '-' + k + ')'
  const gradient = (k, stops, angle = 0) =>
    `<linearGradient id="${id}-${k}" gradientTransform="rotate(${angle} .5 .5)">${stops
      .split(' ')
      .map(
        (c, i, a) =>
          `<stop offset="${i / (a.length - 1)}" stop-color="#${c}"/>`,
      )
      .join('')}</linearGradient>`
  const base = (
    x,
    y,
    r,
    stamp,
  ) => `<g transform="translate(${x} ${y}) rotate(-27) scale(${r} ${r * (stamp ? 0.81 : 0.48)})">
   <path d="M-76 0V15A76 76 0 0 0 76 15V0Z" fill="${ref('rim')}" stroke="#cf905d" stroke-width="1"/>
   <circle r="76" fill="${ref('rim')}" stroke="#f7bc79" stroke-width="1.2"/>
   <circle r="72" fill="#0a1115"/><circle r="70.5" fill="${ref('case')}" stroke="#353f43"/>
   <circle r="63" fill="${ref('face')}" stroke="url(#${id}-rim)" stroke-width="1.8"/>
   <circle r="60" fill="none" stroke="#00090b" stroke-width="1.5"/>
   ${!stamp ? `<circle r="43" fill="none" stroke="#82ffe1" stroke-width="12"/><circle r="28" fill="#10474a"/>` : `<g transform="skewX(-15)"><use href="#mark" x="-43" y="-38" width="86" height="86" color="#190d09"/><use href="#mark" x="-43" y="-40" width="86" height="86" color="#983d11"/><use href="#mark" x="-43" y="-44" width="86" height="86" color="#ff762a"/></g>`}
 </g>`
  const ring = `<g transform="rotate(-15)">
    <ellipse rx="145" ry="44" stroke="#ff762e" stroke-width="4"/>
    <ellipse rx="147" ry="47" stroke="#ff8c39" opacity=".35"/>
    <ellipse rx="140" ry="41" stroke="#ffb161" opacity=".4"/>
    <g class="satellite">
      <circle r="28" fill="${ref('aura')}"/>
      <path d="M0-18 Q1-1 18 0 Q1 1 0 18 Q-1 1 -18 0 Q-1-1 0-18" fill="#ffbc51" stroke="#ffaf32" stroke-width="1.5"/>
      <path d="M0-12 Q1-1 12 0 Q1 1 0 12 Q-1 1 -12 0 Q-1-1 0-12" fill="white"/>
    </g>
  </g>`
  const art =
    kind === 'market'
      ? base(-34, 26, 0.78, false) + base(23, -35, 0.88, false)
      : base(30, 18, 0.78, true) +
        base(-7, 0, 0.78, true) +
        base(-45, -20, 0.78, true)
  return `<svg viewBox="-172 -99 344 198" aria-hidden="true" class="pageOrbit" fill="none">
 <defs>
 ${gradient('rim', '553526 ffdba2 593b28 161a1c 6f6863 ebc090 2a2020 a96741 ffd9ab 304048')}
 ${gradient('case', 'ffffff 6f7476 f4d8b4 302c29 79746b 191512 e8c195', 63)}
 ${gradient('face', '737573 20292d 10161b 080c10 25292d', 68)}
 <radialGradient id="${id}-aura"><stop stop-color="#ffec79"/><stop offset=".19" stop-color="#ff8b19" stop-opacity=".72"/><stop offset="1" stop-color="#ff5900" stop-opacity="0"/></radialGradient>
 <clipPath id="${id}-back"><path transform="rotate(-15)" d="M-195 0H195V-120H-195Z"/></clipPath>
 <clipPath id="${id}-front"><path transform="rotate(-15)" d="M-195 0H195V120H-195Z"/></clipPath>
 </defs>
 <g class="tokenPlane"><g opacity=".78" clip-path="${ref('back')}">${ring}</g><g class="dieFace">${art}</g><g clip-path="${ref('front')}">${ring}</g></g>
 </svg>`
}
