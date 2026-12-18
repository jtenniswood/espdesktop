const site = 'https://espdesktop.com'
function link(label, path, style = '') {
  return `<a class="${style}" href="${site}${path}" target="_blank" rel="noopener noreferrer">${label}</a>`
}
const btn = (label, action, style = '') => `<button class="${style}" data-action="${action}">${label}</button>`
const mark = `<span class="brand"><i aria-hidden="true"><b></b><b></b><b></b><b></b></i>EspDesktop</span>`
const arrow = icon('arrow')
const guide = '/screens/4848s040'
const demoButton = btn('Try the demo '+icon('down'),'launcher','jump')
const actions = primary => `<div class="actions">${primary}${demoButton}</div>`
const more = icon('northeast')
const num = n => String(n).padStart(2,'0')
function nav(label = 'Get started', first = 'Features') {
  return `<header class="top">${mark}
    <nav>${btn(first, 'story')}${link('Display',guide)}${btn('FAQ','questions')}</nav>
    ${btn(label + arrow, 'setup','nav-cta')}
  </header>`
}

function launcher() {
  return `<section class="launcher" tabindex="-1" aria-label="App launcher demo">
    <div>
      <small>APP LAUNCHER</small>
      <h2>Try a tap.</h2>
      <div class="launcher-message">
        <p>Choose an app to see what the touchscreen sends to your computer. This preview runs in your browser.</p>
        <div class="feedback" role="status"></div>
      </div>
      ${link('Try the full editor '+more,'/editor-demo/index.html','cta')}
    </div>
    ${display(apps.map(app => tile('launch-'+app,app,appIcon(app))).join(''))}
  </section>`
}

const faq = [
  ['Is EspDesktop free?', 'Yes. The app and firmware are free. You buy the touchscreen separately.'],
  ['Which computers does it work with?', 'Use a Mac with Apple silicon running macOS 13 or later, or a Windows 11 PC.'],
  ['Do I need Home Assistant?', 'No. The display pairs directly with the companion app on your local network.'],
  ['Can I change the layout?', 'Yes. Use the web editor to move tiles, change icons and organise your controls into pages.']
]

function setup(title) {
  return `<section class="setup" tabindex="-1">
    <h2>${title}</h2>
    <div class="steps">
      <div><small>01</small><h3>Get the screen</h3><p>Look for the 4-inch Guition ESP32-S3 4848S040. The display costs about $26 / £20.</p>${link('Where to buy '+more,guide+'#where-to-buy')}</div>
      <div><small>02</small><h3>Install EspDesktop</h3><p>Plug in a USB-C data cable, install the free firmware in Chrome or Edge and join 2.4 GHz Wi-Fi.</p>${link('Installation guide '+more,guide+'#install')}</div>
      <div><small>03</small><h3>Pair the free app</h3><p>Choose your computer, then enter the code on the screen to pair it over your local network.</p>${link('macOS '+more,'/macos')} ${link('Windows '+more,'/windows')}</div>
    </div>
  </section>
  <section class="questions" tabindex="-1">
    <h2>Questions</h2>
    <div>
      ${faq.map(([q,a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}
      ${link('Read the full FAQ '+more,'/reference/faq')}
    </div>
  </section>
  <footer>${mark}${link('Downloads','/download')}${btn('FAQ','questions')}${btn('Back to top ↑','top')}</footer>`
}
function duo(heading, body, label, path, image) {
  return `<section class="story duo" tabindex="-1">
    ${photo(image)}<div><h2>${heading}</h2><p>${body}</p>${link(label+' '+more,path,'cta')}</div>
  </section>`
}

const layouts = [
  ['desk','Everyday apps','Start with your favourites. Put the apps, folders and sites you open every day on a screen beside your keyboard.'],
  ['slack','Slack shortcuts','Bring search, new messages and unread chats to the front when you switch to Slack.'],
  ['obs','OBS Studio','Switch scenes and start a recording from your desk while OBS stays in the background.']
]
function galleryFrame(n) {
  const [image, label] = layouts[n]
  return `${photo(image)}<figcaption><small>${num(n+1)} / 03</small> ${label}
    ${tile('previous-photo','Previous photo',icon('left'))}${tile('next-photo','Next photo',icon('right'))}</figcaption>`
}
const shortcuts = [
  ['Search Slack', ['⌘','K'], 'search'],
  ['Screenshot', ['⇧','⌘','4'], 'camera'],
  ['Lock Mac', ['⌃','⌘','Q'], 'lock'],
  ['Copy', ['⌘','C'], 'copy']
]
function keyExample(index) {
  const [name,keys] = shortcuts[index]
  return `<div class="key-row">${keys.map(k=>`<kbd>${k}</kbd>`).join('<span>+</span>')} ${arrow} <strong>${name}</strong></div>`
}
const editorColours = ['#414eea','#177962','#b93f4e','#6a4695','#303540']
function editor() {
  return `<div class="editor">
    <div class="window-bar"><i></i><i></i><i></i><b>Layout editor</b>${tile('reset','Reset layout',icon('reload'))}</div>
    <div class="workbench">
      <div class="canvas">
        ${display(apps.map((a,i)=>tile('select-'+i,a,appIcon(a))).join(''))}
      </div>
      <div class="edit-tools">
        <strong>Tile colour</strong>
        <div class="palette">${editorColours.map((c,i)=>tile('paint-'+i,['Blue','Green','Red','Purple','Grey'][i],`<i style="background:${c}"></i>`)).join('')}</div>
        <strong>Change app</strong>
        <div class="palette">${apps.map(a=>tile('app-'+a,a,appIcon(a))).join('')}</div>
      </div>
    </div>
  </div>`
}

const spectrum = `<div class="spectrum" aria-hidden="true">${Array.from({length:150},(_,i)=>{
  const y = (0.85 + 0.38*Math.sin(i*0.51) + .19*Math.sin(i*1.78)) * (0.6 + 0.4*Math.sin(i*.19))
  return `<i style="height:${(y*67).toFixed(1)}%"></i>`
}).join('')}</div>`
const orbitApps = ['Slack','Finder','Calendar','ChatGPT','Mail','Safari','Notes','Claude']
const uses = {
  Slack: 'Start a message or check what you missed. Let your screen bring up Slack shortcuts when you switch to the app.',
  Finder: 'Open Finder or jump straight to a folder you’ve approved, like Downloads or the project you’re working on.',
  Calendar: 'Open Calendar from the touchscreen. Add a keyboard shortcut to jump back to today.',
  ChatGPT: 'Give ChatGPT a place on your desk. Add a keyboard shortcut for your next conversation.',
  Mail: 'Open Mail and put the shortcut for a new message next to your inbox.',
  Safari: 'Launch Safari from one tile. Use another to open a frequent website in your default browser.',
  Notes: 'Bring Notes to the front and give the keyboard shortcut for a new note its own button.',
  Claude: 'Add Claude to your launcher and customise the shortcuts on its own page.'
}
const concepts = [
  {
    name: 'Soft Landing', id: 'soft',
    summary: 'A sculptural close-up puts the little screen centre stage.',
    hero: () => `${nav('Get started','How it works')}
      <div class="soft-title">
        <h1>Your desk, <em>one tap</em> away.</h1>
        <p>Put your apps, folders and shortcuts on a 4‑inch screen. <br>Made for Mac and Windows.</p>
        ${actions(btn('Set up your display '+arrow,'setup','cta'))}
      </div>
      <div class="product">${wire}${display()}</div>
      <div class="annotations"><span>4″ touchscreen</span><span>Custom app tiles</span></div>`,
    story: () => duo('It changes with you.', 'Open Slack and your app launcher can turn into a page of shortcuts for new messages, search and unread chats.', 'Explore shortcut pages','/mac-controls/shortcuts','slack'),
    close: 'Put one on your desk.'
  },
  {
    name: 'Desk Journal', id: 'journal',
    summary: 'Warm photography tells three small stories about everyday work.',
    hero: () => `${nav('Set up','The story')}
      <div class="journal-copy"><small>DESK TOOLS &nbsp; / &nbsp; Nº 01</small>
        <h1>A little more<br>room to <em>think.</em></h1>
        <p>Move the shortcuts you reach for all day onto a small touchscreen next to your keyboard. Pair it with your Mac or Windows PC.</p>
        ${actions(btn('Explore the setup '+arrow,'setup','cta'))}
      </div>
      <div class="journal-note">4-inch display <i></i> About £20 / $26 <i></i> Free app</div>
      <figure data-index="0">${galleryFrame(0)}</figure>`,
    story: () => duo('Keep the work in view.', 'When you’re recording a tutorial, every window switch shows. Leave your slides in place and control OBS Studio from the desk.', 'See the OBS controls','/obs-studio','scenes'),
    close: 'Three steps to get started.'
  },
  {
    name: 'Live Console', id: 'studio',
    summary: 'A viewfinder and audio waveform frame a real OBS setup for creators.',
    hero: () => `${nav('Get the setup','OBS Studio')}
      <div class="studio-copy"><small><i></i> ESPDESKTOP &nbsp; / &nbsp; OBS STUDIO</small>
        <h1>Run the<br><em>show<span>.</span></em></h1>
        <p>Cut to camera, mute your mic and hit record from a 4-inch touchscreen. Works with OBS Studio on Mac and Windows.</p>
        ${actions(btn('Build your console '+arrow,'setup','cta'))}
      </div>
      ${spectrum}
      <div class="console">
        <div class="studio-line"><small>CAM 01</small><small class="signal">● &nbsp;DESK VIEW</small></div>
        <div class="viewfinder">${photo('obs')}</div>
        <div class="meter"></div>
      </div>`,
    story: () => `<section class="story" tabindex="-1"><h2>Behind the scenes</h2><div class="tracks">
      ${[['scenes','Cue a scene','Switch from your camera to a screen share.'],['audio','Set the levels','Adjust individual audio sources with a slider.'],['desk','Back to work','Open your apps, folders and sites between takes.']].map(([img,title,body])=>`<div>${photo(img)}<h3>${title}</h3><p>${body}</p></div>`).join('')}</div>${link('Explore OBS Studio '+more,'/obs-studio','cta')}</section>`,
    close: 'Get ready to go live.'
  },
  {
    name: 'Blueprint', id: 'plan',
    summary: 'An exploded drawing and a parts list take makers straight to the build.',
    hero: () => `${nav('Start building','Parts list')}
      <div class="plan-copy"><small>FIG. 01 &nbsp; / &nbsp; DESKTOP CONTROLLER</small>
        <h1>Build your<br>own <em>control<br>panel<span>.</span></em></h1>
        <p>Turn an ESP32 touchscreen into a shortcut pad for Mac or Windows. Install the firmware from your browser and choose your controls.</p>
        ${actions(btn('Parts list '+icon('down'),'story','cta'))}
      </div>
      ${drawing()}<div class="plan-foot"><small>GUITION &nbsp; / &nbsp; 4848S040</small><small>480 × 480 PX &nbsp; + &nbsp; WI-FI</small><small>ILLUSTRATION &nbsp; / &nbsp; NOT TO SCALE</small></div>`,
    story: () => `<section class="story" tabindex="-1"><h2>Parts list</h2><div class="parts">
      ${[['Guition ESP32-S3','4″ · 4848S040','About $26 / £20',guide],['USB-C cable','Data + power','For installation',guide+'#install'],['Companion app','macOS or Windows','Free','/download'],['Printed stand','Optional','Print your own',guide+'-stand']].map(([a,b,c,url],i)=>link(`<small>${num(i+1)}</small><strong>${a}</strong><span>${b}</span><span>${c}</span>${more}`,url)).join('')}</div></section>`,
    close: 'Assembly guide'
  },
  {
    name: 'Keycap Club', id: 'club',
    summary: 'Playful keys and a cartoon hand make complicated shortcuts tangible.',
    hero: () => `${nav('Get started','Shortcuts')}
      <div class="club-copy">
        <h1>Three keys.<br><em>One tap.</em></h1>
        <p>Give tricky shortcuts a button of their own. Build a tiny touchscreen controller for your Mac or Windows PC.</p>
        ${actions(btn('Try a shortcut '+arrow,'story','cta'))}
      </div>
      <div class="key-art">${star}${star}${star}
        <div class="combo"><kbd>⇧</kbd><kbd>⌘</kbd><kbd>4</kbd></div>
        <svg class="doodle" viewBox="0 0 150 132" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" aria-hidden="true"><path d="M15 7c10 75 116 55 90 10C80-18 5 69 97 113l27 8m-43 7 43-7-18-34"/></svg>
        <div class="big-key">${icon('camera')}<b>Screenshot</b></div>${hand}
      </div>
      <div class="tape">${['Open apps','Lock your Mac','Find folders','Switch scenes','Run shortcuts'].map(s=>star+'<span>'+s+'</span>').join('')}${star}</div>`,
    story: () => `<section class="story" tabindex="-1"><div><h2>Pick a button.</h2><p>Try these Mac examples to see the keys each tap replaces.</p></div>
      <div class="shortcut-pad">${shortcuts.map(([name,,symbol],i)=>tile('key-'+i,name,icon(symbol)+name)).join('')}</div>
      <div class="example" aria-live="polite">${keyExample(1)}</div>
      ${link('Make your own '+more,'/mac-controls/shortcuts','cta')}</section>`,
    close: 'Your turn!'
  },
  {
    name: 'Object Index', id: 'index',
    summary: 'A Swiss-style product catalogue pairs bold type with a photo selector.',
    hero: () => `<header class="top"><div class="index-mark">✳</div><span>Touchscreen controller<br>for Mac and Windows</span>
      <nav>${btn('Specifications','story')}</nav>${demoButton}${btn('Get started '+arrow,'setup','nav-cta')}</header>
      <h1>EspDesktop<span>✳</span></h1>
      <div class="catalogue">
        <figure>${photo('desk')}</figure>
        <div class="choices"><small>USE CASES &nbsp; (03)</small>
          ${layouts.map(([,label],i)=>btn(`<small>${num(i+1)}</small>${label}${arrow}`,'view-'+i)).join('')}
          <p aria-live="polite">${layouts[0][2]}</p>
        </div>
      </div>`,
    story: () => `<section class="story" tabindex="-1"><h2>Specifications</h2>
      <div class="stats">${[['4″','Guition 4848S040'],['480 × 480','Display resolution'],['Wi-Fi','2.4 GHz network'],['$26','Approx. display price']].map(([a,b])=>`<div><b>${a}</b><p>${b}</p></div>`).join('')}</div></section>`,
    close: 'Setup'
  },
  {
    name: 'App Orbit', id: 'orbit',
    summary: 'Floating app icons invite visitors to explore shortcuts for familiar tools.',
    hero: () => `${nav('Get started','Apps')}
      <div class="solar"><i></i><i></i><i></i><i></i></div>
      <div class="orb-apps">${orbitApps.map(a=>tile('orbit-'+a,'Explore '+a,appIcon(a))).join('')}</div>
      <div class="orbit-copy"><h1>A screen for<br><em>every app.</em></h1>
        <p>When you switch apps, your shortcuts can follow. <br>Meet the 4-inch touchscreen for Mac and Windows.</p>
        ${actions(btn('Explore apps '+icon('down'),'story','cta'))}
      </div>
      <div class="orbit-note">Select an icon to see what it can do</div>`,
    story: () => `<section class="story" tabindex="-1">
      <div class="switcher">${orbitApps.map(a=>tile('orbit-'+a,a,appIcon(a))).join('')}</div>
      <div class="app-story" aria-live="polite"></div>
      ${link('Set up shortcut pages '+more,'/mac-controls/shortcuts','cta')}</section>`,
    close: 'Choose your first app.'
  },
  {
    name: 'Layout Lab', id: 'lab',
    summary: 'Visitors can customise an example touchscreen right on the homepage.',
    hero: () => `${nav('Set up','How it works')}
      <div class="lab-copy"><small>${icon('grid')} INTERACTIVE PREVIEW</small>
        <h1>Make it<br><em>yours.</em></h1>
        <p>Design a touchscreen for your Mac or PC. Choose a tile, change its colour or swap in a different app.</p>
        ${btn('Try the demo '+icon('down'),'launcher','cta')}
      </div>
      ${editor()}
      <div class="lab-caption">${icon('tick')} Free software ${icon('tick')} 4-inch display ${icon('tick')} Mac & Windows</div>`,
    story: () => duo('From browser to desk.', 'Pair your display, then arrange apps, shortcuts and folders in its web editor. Put the controls you use most within reach.', 'See the display',guide,'desk'),
    close: 'Build your first layout.'
  },
  {
    name: 'Pocket Money', id: 'poster',
    summary: 'A high-contrast hardware poster leads with what the screen costs.',
    hero: () => `${nav('Get the screen','Pricing')}
      <div class="poster-copy"><h1>Small<br>screen.<br><em>Big moves.</em></h1>
        <p>Turn a £20 touchscreen into a shortcut pad for Mac or Windows. The app and firmware are free.</p>
        ${actions(btn('See what you need '+arrow,'setup','cta'))}
      </div>
      <div class="product">${wire}${display()}</div>
      <div class="sticker">${burst}<div><small>SCREEN</small><b>~$26</b><small>OR £20</small></div></div>
      <div class="poster-foot"><b>01 / ESPDESKTOP</b><b>4″ TOUCHSCREEN</b><b>MAC + WINDOWS</b></div>`,
    story: () => `<section class="story" tabindex="-1">
      <h2>What it costs.</h2>
      <div class="receipt"><div>Guition display <b>≈ £20</b></div><div>EspDesktop firmware <b>Free</b></div><div>Mac or Windows app <b>Free</b></div><p>Use your own USB-C data cable. Display prices vary by seller and shipping.</p>${link('Find the screen '+more,guide+'#where-to-buy','cta')}</div></section>`,
    close: 'Get going.'
  },
  {
    name: 'Classic Desktop', id: 'classic',
    summary: 'A pixel landscape and working desktop icons turn the page into a mini OS.',
    hero: () => `<header class="top">${mark}${btn('Setup','setup')}${btn('FAQ','questions')}<span>${icon('wifi')} &nbsp; 09:41</span></header>
      <div class="landscape" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <div class="desktop-icons">${btn(icon('monitor')+'Welcome','welcome')}${btn(icon('folder')+'Setup','setup')}${link(icon('download')+'Downloads','/download')}</div>
      <div class="classic-window">
        <div class="titlebar"><i></i><strong>Welcome to EspDesktop</strong><i></i></div>
        <div class="window-body">${photo('desk')}
          <div><h1>Meet your<br>new <em>sidekick.</em></h1>
          <p>A little touchscreen that opens apps, finds folders and runs shortcuts on your Mac or Windows PC.</p>
          <div class="actions">${btn('Get started','setup','cta')}${btn('Try demo','launcher','cta jump')}</div></div>
        </div>
      </div>
      <div class="taskbar">${btn(icon('grid')+' Start','setup')}${btn('Welcome','welcome')}${btn('Controls','story')}</div>`,
    story: () => `<section class="story" tabindex="-1"><div class="titlebar"><i></i><strong>Controls</strong><i></i></div>
      <div class="files">${[['grid','Applications','apps'],['keys','Shortcuts','shortcuts'],['folder','Folders','folders'],['globe','Websites','websites']].map(([symbol,label,path])=>link(icon(symbol)+label,'/mac-controls/'+path)).join('')}</div></section>`,
    close: 'Setup assistant'
  }
]

function render(concept, preview) {
  return `<article class="${concept.id}${concept.classes ? ' '+concept.classes : ''}">
    <section class="hero">${concept.hero()}</section>
    ${preview ? '' : concept.story() + launcher() + setup(concept.close)}
  </article>`
}
