// All layers share the same tangent at each side. A stroke on a partial
// ellipse would stick out by half its width at the ends of the light strip.
function shell(radius, top, depth, color) {
  const arc = 'A' + radius + ' ' + radius * 0.46 + ' 0 0 0 '
  return `<path d="M-${radius} ${top}v${depth}${arc}${radius} ${top + depth}v-${depth}${arc}-${radius} ${top}Z" fill="${color}"/>`
}
function contacts() {
  const p = (a, level) =>
    [Math.cos(a) * 96, Math.sin(a) * 44.16 + level].join(' ')
  return Array.from({ length: 21 }, (_, i) => {
    const a = ((i + 0.7) * Math.PI) / 22,
      b = ((i + 1.33) * Math.PI) / 22
    return `<path d="M${p(a, 25)}A96 44.16 0 0 1 ${p(b, 25)}V${Math.sin(b) * 44.16 + 34}A96 44.16 0 0 0 ${p(a, 34)}Z"/>`
  }).join('')
}
const pins = contacts()
const lid = `<ellipse rx="100" ry="46" fill="#879fa6"/>
 <ellipse rx="99" ry="45" fill="#162930"/>
 <ellipse rx="92" ry="41.5" fill="none" stroke="#48616a" stroke-width=".9"/>
 ${shell(80, -6, 6, '#3a505a')}
 <ellipse cy="-6" rx="80" ry="36.8" fill="#0d191f" stroke="#879da6" stroke-width=".9"/>
 <ellipse cy="-6" rx="74" ry="33.8" fill="#111f24" stroke="#405962" stroke-width=".8"/>
 ${['#773516', '#a4421e', '#d45922', '#ef692e', '#ff8544'].map((color, i) => `<g transform="translate(0 ${-6 - i}) matrix(1 -.5 1 .5 0 0)"><use href="#mark" width="64" height="64" x="-32" y="-32" color="${color}"/></g>`).join('')}`
export function coin(x, y, scale, count = 1, accent = '#77fcd2') {
  return `<g class="roundDie" transform="translate(${x} ${y}) scale(${scale})" color="${accent}" shape-rendering="geometricPrecision">
 ${Array.from(
   { length: count },
   (_, n) => `<g transform="translate(0 ${-33 * n})">
 <g class="coinLevel" style="--slot:${n}">
 ${n ? '' : shell(96, 17, 17, '#08151a') + '<g fill="#bdcfd4">' + pins + '</g>'}
 ${shell(100, 0, 26, '#1b323c')}
 ${shell(98, 0, 22, 'currentColor')}
 ${shell(100, 0, 19, '#28414a')}
 ${shell(100, 0, 14, '#0d1c22')}
 ${shell(100, 0, 12, '#1d313a')}
 ${n === count - 1 ? lid : '<ellipse rx="100" ry="46" fill="#15252e" stroke="#516770"/>'}
 </g></g>`,
 ).join('')}</g>`
}
