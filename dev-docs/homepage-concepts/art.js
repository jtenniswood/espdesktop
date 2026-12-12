// Shared line icons, touchscreen illustrations and artwork for the prototypes.
const paths = {
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  northeast: 'M5 19 19 5M6 5h13v13',
  left: 'm15 5-7 7 7 7',
  right: 'm9 5 7 7-7 7',
  down: 'M12 3v18M5 14l7 7 7-7',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  star: 'm12 2 3.1 6.5 7.2.9-5.2 5.1 1.2 7.1-6.3-3.4-6.3 3.4 1.2-7.1-5.2-5.1 7.2-.9Z',
  phone: 'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2ZM11 19h2',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 10v2a7 7 0 0 0 14 0v-2M12 19v3',
  mute: 'M9 5a3 3 0 0 1 6 0v6M9 10v2a3 3 0 0 0 4.5 2.5M5 10v2a7 7 0 0 0 11.8 5M19 13v-3M12 19v3M2 2l20 20',
  camera: 'M3 6h12v12H3zM15 10l6-4v12l-6-4Z',
  monitor: 'M2 4h20v13H2zM12 17v3M8 21h8',
  rec: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  play: 'M6 3v18l14-9Z',
  folder: 'M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  wifi: 'M2 8q10-9 20 0M5 12q7-7 14 0M8 16q4-4 8 0M12 20v-.1',
  lock: 'M5 10h14v11H5zM8 10V6a4 4 0 1 1 8 0v4M12 15v2',
  copy: 'M8 8h13v13H8ZM4 16H3V3h13v1',
  tick: 'm4 12 5 5 11-11',
  keys: 'M1 5h22v14H1zM5 9h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1M8 15h8',
  music: 'M8 17V5l13-3v13M8 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  reload: 'M20 10a8 8 0 1 0 0 5M20 4v6h-6',
  download: 'M12 2v14m-5-5 5 5 5-5M3 17v4h18v-4'
}
function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="${paths[name]}"/></svg>`
}

const apps = ['Finder','Safari','Calendar','Mail','Slack','Notes','Claude','ChatGPT','Athena']
const appIcon = name => `<img alt="${name}" src="../../docs/public/editor/icons/${name.toLowerCase()}.png">`
const photos = {
  desk: ['espdesktop-desk','EspDesktop showing nine app icons beside a keyboard'],
  slack: ['espdesktop-slack-subpage','The display showing Slack shortcuts'],
  obs: ['obs/home','Record, stream and mix controls on the touchscreen'],
  scenes: ['obs/scenes','Buttons for switching OBS scenes'],
  audio: ['obs/audio','Microphone and desktop volume sliders'],
}
const photo = key => `<img class="photo" src="../../docs/public/images/${photos[key][0]}.jpg" alt="${photos[key][1]}">`
const tile = (action, label, contents) => `<button data-action="${action}" aria-label="${label}">${contents}</button>`

function display(content = apps.map(appIcon).join('')) {
  return `<div class="panel"><div class="glass"><div class="tiles">${content}</div></div></div>`
}

const wire = `<svg class="wire" viewBox="0 0 700 400" fill="none" aria-hidden="true">
  <g stroke-linecap="round">
    <path d="M20 299C235 299 185 67 372 75S541 288 735 189" stroke="#55535c" stroke-width="19" opacity=".25" transform="translate(0 7)"/>
    <path d="M20 299C235 299 185 67 372 75S541 288 735 189" stroke="#bab8b8" stroke-width="18"/>
    <path d="M20 296C235 296 185 64 372 72S541 285 735 186" stroke="#ecebed" stroke-width="15"/>
    <path d="M20 292C235 292 185 60 372 68S541 281 735 182" stroke="white" stroke-width="5"/>
  </g>
  <rect y="279" width="53" height="40" rx="6" fill="#d7d6d6"/>
  <rect y="277" width="52" height="34" rx="6" fill="#fafafa"/>
</svg>`

function drawing() {
  // The front, board and housing share the same axonometric projection.
  const layer = (y, body) => `<g transform="translate(292 ${y}) matrix(1 .46 -1 .46 0 0)">${body}</g>`
  const plate = `<path d="M0 0H216V216H0Z" fill="#153eee"/>`
  const rim = `<path d="m-216 99.4 0 12 216 99.4 216-99.4v-12L0 198.8Z" fill="#1436c8"/>
    <path d="M0 198.8v12m49-34v6l32-15v-6" />`
  const chips = Array.from({length:13},(_,i)=>`<path d="M${55+i*7} 58v9m0 86v8M57 ${68+i*6}h-9m97 0h10"/>`).join('')
  const squares = apps.map((_,i)=>`<rect x="${17+i%3*62}" y="${17+Math.floor(i/3)*62}" width="57" height="57" rx="9"/>`).join('')
  return `<svg class="blueprint" viewBox="0 0 600 572" role="img" aria-label="Exploded illustration of the touchscreen, ESP32 board and case">
    <g fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round">
      <g opacity=".55" stroke-dasharray="5 6"><path d="M76 136V423M292 37V324M508 136V423M292 235V520"/></g>
      <g transform="translate(292 324)">${rim}</g>
      ${layer(324,plate+'<rect x="9" y="9" width="198" height="198"/><rect x="18" y="18" width="180" height="180" stroke-dasharray="3 5"/><path d="M36 47h55v24H36zM125 133h55v24h-55z"/>')}
      <g transform="translate(292 178)">${rim}</g>
      ${layer(178, plate+chips+'<path d="M58 67h87v85H58zM21 37h12v67H21zM174 70h30v82h-30zM55 173h51v18H55zM70 45V27h106v35h18M68 39h-9v-9H15v129h25v18h9M175 165v28h-42v-32M35 79h10M35 95h10"/><text x="68" y="115" stroke="none" fill="white" font-family="monospace" font-size="21">ESP32</text>')}
      <g transform="translate(292 37)">${rim}</g>
      ${layer(37,plate+'<rect x="11" y="11" width="194" height="194" fill="#204eff"/>'+squares)}
      <g stroke="#edff73" stroke-width="2"><path d="M358 122h96l61-61h48M169 294H55l-21 21M400 459h73l44 44h51"/>
        <circle cx="358" cy="122" r="4" fill="#edff73"/><circle cx="169" cy="294" r="4" fill="#edff73"/><circle cx="400" cy="459" r="4" fill="#edff73"/></g>
    </g>
    <g font-family="monospace" font-size="17" fill="#edff73"><text x="453" y="47">4″ DISPLAY</text><text x="27" y="339">ESP32-S3</text><text x="519" y="489">CASE</text></g>
  </svg>`
}

const hand = `<svg class="hand" viewBox="0 0 160 170" aria-hidden="true">
  <g fill="#fffdf6" stroke="#171217" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M122 145c27-31 20-57 14-81-5-21-25-15-25-4-1-24-24-26-29-8-4-20-25-17-27-2L50 18C48-2 20 2 22 25l10 66C17 68-4 83 6 100c17 32 38 46 58 48Z"/>
    <path d="M55 48l4 23m23-23 3 20m26-11 1 15M30 89q14 1 21 18M61 140q38-13 70-7c12 2 13 23 1 24l-65 8c-14 2-19-19-6-25Z"/>
  </g>
</svg>`
const burst = `<svg class="burst" viewBox="-100 -100 200 200" aria-hidden="true"><polygon fill="currentColor" points="${Array.from({length:36},(_,j)=>{
  const a = j*Math.PI/18, r = j%2 ? 84 : 100
  return [Math.cos(a)*r,Math.sin(a)*r].join(',')
}).join(' ')}"/></svg>`
const star = `<svg viewBox="-50 -50 100 100" aria-hidden="true"><path d="M0-49Q4-4 49 0 4 4 0 49-4 4-49 0-4-4 0-49Z" fill="currentColor" stroke="#181119" stroke-width="3"/></svg>`
