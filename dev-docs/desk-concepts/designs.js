const icons = {
  arrow: 'M3 12h18m-7-7 7 7-7 7',
  up: 'M5 19 19 5M5 5h14v14',
  down: 'M12 3v18m-7-7 7 7 7-7',
  left: 'm15 5-7 7 7 7',
  right: 'm9 5 7 7-7 7',
  phone: 'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2ZM11 19h2',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  photo: 'M3 4h18v16H3zM3 17l7-7 5 5 2-2 4 4M16 8h.2',
  heart: 'M12 21 3.8 13C-3 5.8 7.1-1 12 6.4 16.9-1 27 5.8 20.2 13Z',
  moon: 'M21 14A9.4 9.4 0 0 1 10 3a9.2 9.2 0 1 0 11 11Z',
  expand: 'M3 9V3h6M15 3h6v6M3 15v6h6m6 0h6v-6',
  play: 'M7 4v16l13-8Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5M18.5 18.5 20 20M4 20l1.5-1.5m13-13L20 4'
}
const icon = name => `<svg class="${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`
const mark = `<span class="mark"><i aria-hidden="true"></i>EspDesktop</span>`
const docsLink = (path, text, style = '') => `<a class="${style}" href="https://espdesktop.com${path}" target="_blank" rel="noopener noreferrer">${text}</a>`
const button = (target,text,style='')=>`<button class="${style}" data-show="${target}">${text}</button>`
const demo = '/editor-demo/index.html'
const guide = '/screens/4848s040'
const action = label=>button('setup', label + icon('arrow'),'primary')
const explore = label=>button('features',label+icon('down'),'explore')
const full = `<button class="zoom" data-show="photo" aria-label="View the full desk photo">${icon('expand')}</button>`
const figures = {
  apps: ['App launcher', 'Open the tools you use most', 'Give your favourite apps, project folders and websites a place beside the keyboard.', 'espdesktop-desk','/mac-controls/apps'],
  keys: ['Shortcuts', 'One tap for a shortcut', 'Give a key combination its own button. Switch to Slack and bring up search or a new message right on the touchscreen.', 'espdesktop-slack-subpage','/mac-controls/shortcuts'],
  sound: ['Audio', 'Mix without leaving OBS', 'Control individual audio sources in OBS Studio. Bring the music down or mute your microphone while you record.', 'obs/audio','/obs-studio'],
  obs: ['OBS Studio', 'Switch scenes from your desk', 'Cut from camera to screen share in OBS Studio, or start a recording while your work stays in view.', 'obs/scenes','/obs-studio']
}
const photoURL = id => `images/${id}.jpg`
const detailURL = name => `../../docs/public/images/${name}-960.avif`
const picture = d => `<figure class="scene"><img src="${photoURL(d.id)}" alt="${d.alt}">${full}</figure>`

function header(first='What it does',last='Get started') {
  return `<header>${mark}
    <nav>${button('features',first)}${docsLink(guide,'Display')}${docsLink('/reference/faq','FAQ')}</nav>
    ${button('setup',last+icon('up'),'start')}
  </header>`
}

function controller(d) {
  const [label,,,image] = figures[d.shot]
  return `<button class="device" data-show="controller" aria-label="Enlarge EspDesktop — ${label}">
    <img src="${detailURL(image)}" alt="EspDesktop showing ${label.toLowerCase()} controls">
    <span>${icon('expand')}</span>
  </button>`
}

const desks = [
  {
    id:11, name:'Window Seat', theme:'maple', first:'keys', shot:'apps',
    summary:'A laptop, an external monitor and a tangle of leads in a converted loft.',
    alt:'Laptop, trackpad and monitor by a brick wall and a tall window',
    photographer:'Jonathan Kemper', year:2020,
    source:'https://unsplash.com/photos/black-flat-screen-computer-monitor-on-brown-wooden-desk-H488ymQgIgM',
    hero: d=>`${picture(d)}${header('How it works','Set up')}
      <div class="copy">
        <h1>Room to<br><em>think.</em></h1>
        <p>Keep your work in view. Move your favourite Mac or Windows shortcuts to a small touchscreen beside your keyboard.</p>
        ${action('Discover EspDesktop')}
      </div><div class="footnote">${explore('Explore the controls')}</div>`
  },
  {
    id:12, name:'Off Hours', theme:'night', first:'apps', shot:'keys',
    summary:'A coffee cup and a second screen on a narrow desk by the blinds.',
    alt:'A monitor, a laptop and a takeaway cup on a wooden desk beside a window',
    photographer:'Max Andrey', year:2019,
    source:'https://unsplash.com/photos/home-office-workspace-with-wooden-desk-TlRQin0iwjE',
    hero: d=>`${picture(d)}${header('Controls','Pair a display')}
      <div class="copy">
        <small>${icon('moon')} AFTER HOURS</small>
        <h1>Stay in<br>your <em>flow.</em></h1>
        <p>Open a project, launch an app or run a shortcut from a 4-inch display. Pair it with your Mac or Windows PC.</p>
        ${action('Get started')} ${docsLink(demo,'Try the editor '+icon('up'),'secondary')}
      </div><div class="night-line"><i></i><span>macOS &nbsp; / &nbsp; Windows</span></div>`
  },
  {
    id:13, name:'Out of Office', theme:'colour', first:'keys', shot:'apps',
    summary:'The everyday kit that travels with a laptop.',
    alt:'Laptop, earbuds, phone and plant seen from above on a wooden table',
    photographer:'Julian Steenbergen', year:2021,
    source:'https://unsplash.com/photos/macbook-pro-on-brown-wooden-table-eSr6s_8OOs4',
    hero: d=>`${header('Shortcuts','Start here')}${picture(d)}
      <div class="copy">
        <h1>Tap. <br>Done!</h1>
        <p>Turn tricky shortcuts into buttons on a tiny touchscreen for Mac or Windows.</p>
        ${action('Make your own')}
      </div>
      <div class="sticker"><span>4-inch</span><b>touch</b><span>display</span></div>`
  },
  {
    id:14, name:'Daylight', theme:'sea', first:'apps', shot:'apps',
    summary:'A white iMac desk between two tall windows.',
    alt:'A desktop computer and speakers by two windows in a bright office',
    photographer:'Gabriel Beaudry', year:2018,
    source:'https://unsplash.com/photos/white-imac-on-top-white-desk-ntX2TjKrzLc',
    hero: d=>`${header('Explore','Get started')}
      <div class="copy"><h1>A clearer <em>desktop.</em></h1>
        <p>Put your apps and shortcuts on a separate touchscreen for Mac and Windows.</p>
      </div>
      ${picture(d)}<div class="sea-link">${explore('See how it works')}</div>`
  },
  {
    id:15, name:'Graphite', theme:'graphite', first:'keys', shot:'keys',
    summary:'A compact workspace with a mesh chair and a long keyboard mat.',
    alt:'Desk with computer, silver bottle, tiny plants and a black mesh chair',
    photographer:'Nubelson Fernandes', year:2021,
    source:'https://unsplash.com/photos/a-desk-with-a-computer-monitor-keyboard-mouse-and-a-plant-O2brMEPASGc',
    hero: d=>`${picture(d)}${header('Functions','Setup')}
      <div class="copy"><small>01 &nbsp; / &nbsp; TOUCH CONTROLLER</small>
        <h1>Within<br>reach<span>.</span></h1>
        <p>Launch apps and run keyboard shortcuts on Mac or Windows. Choose a tile. Give it a job.</p>
        ${action('Build your layout')}
      </div>
      <div class="specs"><span>ESP32-S3</span><span>4″ DISPLAY</span><span>480 × 480</span><span>2.4 GHz WI-FI</span></div>`
  },
  {
    id:16, name:'Side A', theme:'vinyl', first:'sound', shot:'sound',
    summary:'A recording desk tucked between a microphone and a stack of synths.',
    alt:'Audio equipment, boom microphone and keyboards in a recording studio',
    photographer:'TStudio_lv', year:2021,
    source:'https://unsplash.com/photos/a-recording-studio-with-a-microphone-and-keyboard-gGhHU8Ji7Gs',
    hero: d=>`${header('Controls','Get started')}
      ${picture(d)}
      <div class="copy"><i class="record" aria-hidden="true"></i>
        <h1>Find your<br><em>rhythm.</em></h1>
        <p>Give your studio shortcuts a touchscreen of their own. Launch your music apps and mix OBS audio on Mac or Windows.</p>
        ${button('features',icon('play')+' Explore the controls','primary')}
      </div>
      <div class="sleeve">SIDE A &nbsp; • &nbsp; THE HOME STUDIO</div>`
  },
  {
    id:17, name:'Olive', theme:'petal', first:'apps', shot:'apps',
    summary:'An iMac, a green chair and a single pot plant.',
    alt:'An iMac and a potted plant on a mid-century desk with a green chair',
    photographer:'Fujiphilm', year:2021,
    source:'https://unsplash.com/photos/a-desk-with-a-computer-and-a-potted-plant-4-tL5J-N-JA',
    hero: d=>`${header('Layouts','Set up')}
      <div class="copy">
        <h1>Make it <em>personal.</em></h1>
        <p>Pick your apps, colours and shortcuts. Design a 4-inch display for your Mac or Windows PC.</p>
        ${docsLink(demo,'Play with the layout '+icon('up'),'primary')}
      </div>
      ${picture(d)}
      <div class="bloom" aria-hidden="true">${Array.from({length:8},(_,i)=>`<i style="rotate:${i*45}deg"></i>`).join('')}<b></b></div>`
  },
  {
    id:18, name:'Wide Angle', theme:'architect', first:'apps', shot:'apps',
    summary:'A developer’s home office with an ultrawide monitor and a mechanical keyboard.',
    alt:'An ultrawide monitor, MacBook, succulents and speakers on a wood desk',
    photographer:'Luke Peters', year:2020,
    source:'https://unsplash.com/photos/black-flat-screen-computer-monitor-on-brown-wooden-desk-rDxfSzXyBqU',
    hero: d=>`${header('Applications','Setup guide')}
      <div class="title-block"><h1>Tools at hand.</h1><p>One touch opens a project folder, app or website. A dedicated touchscreen for Mac and Windows.</p></div>
      ${picture(d)}
      <div class="drawing-label"><small>FIG. 01</small><span>DESKTOP CONTROLLER</span><span>4 IN / 480 PX</span></div>
      <div class="drawing-link">${action('Build your setup')}</div>`
  },
  {
    id:19, name:'First Light', theme:'alpine', first:'keys', shot:'keys',
    summary:'Sun through the leaves, a notebook and a quiet spot to work.',
    alt:'Sunlit desk with a potted plant, open laptop, pen and notebook',
    photographer:'Mikey Harris', year:2020,
    source:'https://unsplash.com/photos/macbook-pro-beside-green-plant-on-table-qVnyj4NYLZs',
    hero: d=>`${picture(d)}${header('Features','Get started')}
      <div class="copy">
        <small>${icon('sun')} MORNING ROUTINE</small>
        <h1>Good morning,<br><em>desktop.</em></h1>
        <p>Start your day with a tap. Open your inbox, your calendar or today’s project on Mac or Windows from one small touchscreen.</p>
        ${action('See what you need')}
      </div>`
  },
  {
    id:20, name:'On Air', theme:'cinema', first:'obs', shot:'obs',
    summary:'A two-screen recording setup with panel lights and a boom mic.',
    alt:'Two desktop monitors flanked by lamps and a microphone on an arm',
    photographer:'Eric Prouzet', year:2020,
    source:'https://unsplash.com/photos/silver-imac-on-brown-wooden-desk-mF_6d_xSsHU',
    hero: d=>`${header('OBS Studio','Get started')}
      ${picture(d)}
      <div class="frame"><small><i></i> ESPDESKTOP &nbsp; / &nbsp; LIVE STUDIO</small><small>01:00:04:12</small></div>
      <div class="copy"><h1>Run the show.</h1>
        <p>Put scene changes and audio controls for OBS Studio on a 4-inch touchscreen for Mac or Windows.</p>
        ${button('features',icon('play')+' See controls','primary')}
      </div>`
  }
]

function detailContent(key) {
  const [label,title,text,photo,guidePath] = figures[key]
  return `<img src="${detailURL(photo)}" alt="EspDesktop product photo showing ${label.toLowerCase()} controls">
    <div><h2>${title}</h2><p>${text}</p>${docsLink(guidePath,'Learn more '+icon('up'),'secondary')}</div>`
}

function details(d) {
  const keys = [d.first,...Object.keys(figures).filter(k=>k!==d.first)]
  return `<section class="features" tabindex="-1">
    <div class="switches" role="group" aria-label="View controls">
      ${keys.map(k=>`<button data-detail="${k}" aria-pressed="${k===d.first}">${figures[k][0]}</button>`).join('')}
    </div>
    <div class="detail" aria-live="polite">${detailContent(d.first)}</div>
  </section>
  <section class="setup" tabindex="-1">
    <h2>Set up EspDesktop</h2>
    <ol>
      <li><h3>Find the screen</h3><p>The 4-inch Guition ESP32-S3 4848S040 costs about £20 / $26. The app and firmware are free.</p>${docsLink(guide+'#where-to-buy','Where to buy '+icon('up'))}</li>
      <li><h3>Install the firmware</h3><p>Connect a USB-C data cable, open the installer in Chrome or Edge and join your 2.4 GHz Wi-Fi network.</p>${docsLink(guide+'#install','Installation guide '+icon('up'))}</li>
      <li><h3>Pair your computer</h3><p>Install the matching EspDesktop app and enter the code on your screen. Then choose your first controls.</p>${docsLink('/macos','Mac '+icon('up'))} ${docsLink('/windows','Windows '+icon('up'))}</li>
    </ol>
  </section>
  <footer>${mark}${docsLink('/download','Downloads')}${docsLink(demo,'Try the editor')}${button('top','Back to top ↑')}</footer>`
}
function render(d,preview=false) {
  return `<article class="${d.theme}"><section class="hero">${d.hero(d)}${controller(d)}</section>${preview?'':details(d)}</article>`
}
