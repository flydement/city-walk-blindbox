/**
 * 步履盲盒 · 盲盒插画（SVG）
 * 同一个模板会用在首屏和开盒仪式两处，uid 用于区分渐变 id。
 */
export function boxArtSvg(uid = 'a') {
  const kraft = `bx-kraft-${uid}`;
  const lid = `bx-lid-${uid}`;
  return `
<svg class="box-svg" viewBox="0 0 360 330" role="img" aria-label="步履盲盒">
  <defs>
    <linearGradient id="${kraft}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#EBD9BA" />
      <stop offset="1" stop-color="#D6BF96" />
    </linearGradient>
    <linearGradient id="${lid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F4E8CF" />
      <stop offset="1" stop-color="#E1CDA5" />
    </linearGradient>
  </defs>

  <ellipse cx="180" cy="304" rx="124" ry="11" fill="#000" opacity="0.14" />

  <g class="box-cards">
    <g class="box-card box-card--1">
      <rect x="92" y="132" width="76" height="96" rx="8" fill="#FBF9F4" stroke="#1E1D1A" stroke-width="2" />
      <circle cx="130" cy="170" r="20" fill="none" stroke="#C5BBA8" stroke-width="1.5" />
      <path d="M130 154l6 16-6-4-6 4z" fill="#C85A32" />
      <path d="M130 186l5-16-5 4-5-4z" fill="#8A8276" opacity="0.7" />
      <text x="130" y="212" text-anchor="middle" class="box-card-title">COMPASS</text>
    </g>
    <g class="box-card box-card--2">
      <rect x="142" y="126" width="76" height="96" rx="8" fill="#FBF9F4" stroke="#1E1D1A" stroke-width="2" />
      <text x="180" y="147" text-anchor="middle" class="box-card-title">MISSION</text>
      <g stroke="#C5BBA8" stroke-width="2" stroke-linecap="round">
        <path d="M166 162h38M166 178h30M166 194h34" />
      </g>
      <g fill="none" stroke="#4A6B53" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M152 161l2.5 2.5 4-5" />
        <path d="M152 177l2.5 2.5 4-5" />
      </g>
      <rect x="150" y="190" width="8" height="8" rx="2" fill="none" stroke="#C5BBA8" stroke-width="1.5" />
    </g>
    <g class="box-card box-card--3">
      <path d="M192 136h76v26a7 7 0 0 0 0 14v26h-76v-26a7 7 0 0 0 0-14z" fill="#FBF9F4" stroke="#1E1D1A" stroke-width="2" stroke-linejoin="round" />
      <path d="M192 169h76" stroke="#C5BBA8" stroke-width="1.5" stroke-dasharray="3 3" />
      <text x="230" y="158" text-anchor="middle" class="box-card-title">TICKET</text>
      <path d="M206 182h34M206 192h22" stroke="#C5BBA8" stroke-width="2" stroke-linecap="round" />
      <circle cx="252" cy="190" r="7" fill="none" stroke="#B93A26" stroke-width="1.6" />
    </g>
  </g>

  <g class="box-body">
    <rect x="64" y="150" width="232" height="150" rx="10" fill="url(#${kraft})" stroke="#1E1D1A" stroke-width="2.5" />
    <rect x="65.5" y="151.5" width="229" height="22" fill="#1E1D1A" opacity="0.08" />
    <path d="M64 200h232" stroke="#1E1D1A" stroke-opacity="0.08" stroke-width="1" />
    <rect x="106" y="192" width="148" height="78" rx="6" fill="#B94E28" />
    <rect x="112" y="198" width="136" height="66" rx="3" fill="none" stroke="#FFFDF8" stroke-opacity="0.6" stroke-dasharray="4 3" />
    <text x="180" y="233" text-anchor="middle" class="box-label-cn">步履盲盒</text>
    <text x="180" y="253" text-anchor="middle" class="box-label-en">CITY WALK · BLIND BOX</text>
  </g>

  <g class="box-lid">
    <rect x="50" y="112" width="260" height="46" rx="8" fill="url(#${lid})" stroke="#1E1D1A" stroke-width="2.5" />
    <rect x="171" y="113.5" width="18" height="43" fill="#B94E28" />
  </g>

  <g class="box-seal">
    <circle cx="180" cy="135" r="17" fill="#B93A26" stroke="#1E1D1A" stroke-width="2" />
    <text x="180" y="141" text-anchor="middle" class="box-seal-text">封</text>
  </g>

  <g class="box-sparkles">
    <path class="box-sparkle" d="M58 72l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="#C85A32" />
    <path class="box-sparkle" d="M302 62l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#A97C1E" />
    <path class="box-sparkle" d="M262 20l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="#C85A32" />
  </g>
</svg>`;
}
