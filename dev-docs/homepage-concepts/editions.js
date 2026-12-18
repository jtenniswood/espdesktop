// The five additional designs share the app launcher and setup flow in concepts.js.
const getStarted = label => actions(btn(label+' '+arrow,'setup','cta'))

// Draw the scenery once. Fixed positions keep the preview and full page identical.
function landscape() {
  let seed = 32
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const repeat = (n,draw) => Array.from({length:n},(_,i)=>draw(i)).join('')
  const stars = repeat(185, () => {
    const x = Math.round(random()*1400), y = Math.round(random()*520)
    return `<circle cx="${x}" cy="${y}" r="${(.4+random()*1.4).toFixed(1)}"/>`
  })
  const pines = repeat(120, i => {
    const x = i < 60 ? i*8 : 1400-(i-60)*8
    const edge = Math.abs(700-x)/700
    const y = 727 - Math.round(145*edge**3)
    const h = (random()*.9+.13)*edge**3
    return `<path transform="translate(${x} ${y}) scale(${h.toFixed(2)})" d="M0-170 14-110 8-112 23-65 13-70 30-19 17-24 34 15 4 11 4 43H-4V11L-34 16-17-24-30-19-13-70-23-65-8-112-14-110Z"/>`
  })
  const water = repeat(87, i => {
    const x = 1055 + (random()-.5)*(175+i*3)
    return `<path d="M${Math.round(x)} ${720+i*2}h${Math.round(random()*95)+3}"/>`
  })
  return `<div class="sky" aria-hidden="true">
    <div class="sun"></div>
    <svg viewBox="0 0 1400 868" preserveAspectRatio="none">
      <g fill="white" opacity=".75">${stars}
        <path d="M208 281l3 17 14 3-14 3-3 17-3-17-14-3 14-3Zm928-145 3 14 13 3-13 3-3 15-3-15-13-3 13-3ZM341 381l2 10 10 2-10 2-2 10-2-10-10-2 10-2Z"/>
        <path d="m104 219 176-86-172 91Zm1058 98 100-53-96 56Z"/>
      </g>
      <path fill="var(--far)" d="M0 469 78 414 117 431 163 405 216 457 255 474 338 428 364 449 377 446 436 501 477 509 596 583 739 572 848 515 899 518 974 554 1041 532 1080 552 1130 542 1252 420 1284 435 1340 381 1400 353V732H0Z"/>
      <path fill="var(--mid)" d="M0 422 61 462 85 463 177 530 200 518 278 545 395 503 451 563 483 565 632 636 785 613 928 553 995 599 1050 581 1080 592 1155 522 1225 471 1264 484 1400 403V735H0Z"/>
      <path fill="var(--near)" d="M0 486 146 546 209 574 281 579 459 652 545 631 742 687 846 630 958 614 1015 646 1113 604 1158 586 1225 567 1264 541 1305 538 1400 474V719H0Z"/>
      <path fill="var(--lake)" d="M0 711H1400V868H0z"/>
      <g opacity=".6" stroke="var(--gleam)" stroke-width="1.6">${water}</g>
      <g fill="var(--trees)">${pines}<path d="M0 573Q265 690 500 720L330 735 375 743 0 788ZM1400 577Q1170 683 900 720L1302 746 1199 753 1400 780Z"/></g>
    </svg>
  </div>`
}
const mountains = landscape()
const afterglow = {
  id:'night', name:'Afterglow', summary:'A lakeside sunset. Switch the sky from dusk to dawn.',
  hero: () => `${mountains}${nav('Get started','How it works')}
    <div class="night-copy">
      <h1>Find your <em>flow.</em></h1>
      <p>Keep your favourite apps and shortcuts on a little touchscreen beside your keyboard. For Mac and Windows.</p>
      ${getStarted('Set up your screen')}
    </div>
    <div class="night-device">${display()}</div>
    <div class="sky-control" role="group" aria-label="Time of day">
      <button aria-pressed="true">☾ &nbsp; Dusk</button><button aria-pressed="false">☼ &nbsp; Dawn</button>
    </div>`,
  connect: page => {
    const switches = page.querySelectorAll('.sky-control button')
    switches.forEach((button,i) => button.onclick = () => {
      page.classList.toggle('dawn', i===1)
      switches.forEach((b,j) => b.setAttribute('aria-pressed',i===j))
    })
  },
  story: () => duo('Stay in the moment.', 'Keep your slides on screen. Switch cameras and adjust your sound in OBS Studio from the touchscreen.', 'Explore OBS controls','/obs-studio','audio'),
  close:'Ready for your desk.'
}

const services = [
  ['Apps','Open an app or bring it to the front.'],
  ['Folders','Jump straight into a project folder.'],
  ['Shortcuts','Give a tricky key combination its own tile.']
]
function transitMap() {
  const lines = [
    ['M-20 534H397Q415 534 428 521L595 354Q609 340 628 340H1030',[[132,534],[320,534],[509,440],[853,340]]],
    ['M733-20V387Q733 408 748 423L965 640',[[733,153],[733,255],[831,506]]],
    ['M525-20V156Q525 174 538 187L677 326Q691 340 710 340H733L733 443Q733 460 721 472L550 643',[[525,119],[611,260],[655,538]]]
  ]
  return `<svg viewBox="0 0 1000 620" aria-hidden="true">
    ${lines.map(([path,stops],i)=>`<g class="track track${i}">
      <path d="${path}" fill="none" stroke="currentColor" stroke-width="16"/>
      ${stops.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="7" stroke="currentColor" stroke-width="5" fill="white"/>`).join('')}
    </g>`).join('')}
  </svg>`
}
const station = {
  id:'express', name:'Express Line', summary:'A transit map where every line leads to your desktop.',
  hero: () => `${nav('Get on board','The screen')}
    <div class="rail-copy">
      <h1>Take the<br>shortcut<span>.</span></h1>
      <p>One tap to open your apps, folders and shortcuts. Turn a 4-inch touchscreen into a control panel for Mac or Windows.</p>
      ${getStarted('Plan your setup')}
    </div>
    <div class="rail-map">${transitMap()}
      <div class="interchange">${display()}</div>
      <div class="station slack-stop">${appIcon('Slack')}Slack</div>
      <div class="station files-stop">${appIcon('Finder')}Finder</div>
      <div class="station web-stop">${appIcon('Safari')}Safari</div>
      <div class="station mail-stop">${appIcon('Mail')}Mail</div>
      <span class="desk-stop">Your desk</span>
    </div>
    <div class="route-picker" role="group" aria-label="Highlight a line">
      ${services.map(([name],i)=>`<button class="track${i}" aria-pressed="false"><b>${i+1}</b> ${name}</button>`).join('')}
      <span aria-live="polite">Select a line</span>
    </div>`,
  connect: page => {
    const lines = page.querySelectorAll('.rail-map .track')
    const keys = page.querySelectorAll('.route-picker button')
    keys.forEach((key,i) => key.onclick = () => {
      const active = key.getAttribute('aria-pressed')==='false'
      lines.forEach((line,j) => line.classList.toggle('faded',active && i!==j))
      keys.forEach((button,j) => button.setAttribute('aria-pressed',active && i===j))
      page.querySelector('.route-picker span').textContent = active ? services[i][1] : 'Select a line'
    })
  },
  story: () => duo('Next stop, Slack.', 'Jump to your unread messages or start a search. Your shortcuts can change when you switch apps.', 'Set up shortcuts','/mac-controls/shortcuts','slack'),
  close:'Three stops to setup.'
}

const scrapbook = {
  id:'scrapbook', name:'Desk Diary', summary:'Flip through a stack of real desk photos on blue graph paper.',
  hero: () => `${nav('Get started','Field notes')}
    <div class="diary-copy">
      <h1>Little things<br>add <em>up.</em></h1>
      <svg viewBox="0 0 260 22" aria-hidden="true"><path d="M5 16Q100-2 255 11Q176 9 50 20" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>
      <p>That folder you open ten times a day? Give it a button. Build a tiny touchscreen of useful things for your Mac or PC.</p>
      ${getStarted('Make your own')}
    </div>
    <div class="prints">
      <div class="print-stack">
        ${layouts.map(([key,label],i)=>`<figure>${photo(key)}<figcaption>${label} <small>${num(i+1)} / 03</small></figcaption></figure>`).join('')}
        <div class="stamp" aria-hidden="true">4″<span>TOUCH</span></div>
      </div>
      <button class="flip">${icon('reload')} Flip photo</button>
      <span role="status" class="diary-live"></span>
    </div>`,
  connect: page => {
    const stack = page.querySelector('.print-stack')
    page.querySelector('.flip').onclick = () => {
      stack.append(stack.querySelector('figure'))
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        stack.querySelector('figure').animate(
          [{ translate:'5% -2%', rotate:'4deg' }, { translate:'0 0', rotate:'-6deg' }],
          {duration:240, easing:'ease-out'})
      }
      page.querySelector('.diary-live').textContent = stack.querySelector('figcaption').textContent
    }
  },
  story: () => duo('A note on shortcuts.', 'When Slack is in front, the screen can bring up buttons for search, new messages and unread chats. Give each app its own page.', 'Make a shortcut page','/mac-controls/shortcuts','slack'),
  close:'The short shopping list.'
}

const stereo = {
  id:'stereo', name:'Hi-Fi', summary:'A brushed metal front panel with a working brightness dial.',
  hero: () => `${nav('Set up','Controls')}
    <div class="deck">
      <div class="faceplate">
        <i></i><i></i><i></i><i></i>
        <div class="grille"></div>
        <div class="deck-copy">
          <small><b></b> ESPDESKTOP &nbsp; / &nbsp; 04</small>
          <h1>In <em>control.</em></h1>
          <p>Put apps, music controls and keyboard shortcuts on a 4-inch touchscreen. Pair it with your Mac or Windows PC.</p>
          ${getStarted('Get started')}
        </div>
        <div class="tuner">
          <label><input type="range" min="30" max="100" value="85" aria-label="Preview brightness" title="Drag left or right to adjust brightness"><span class="dial"></span></label>
          <div><small>PREVIEW BRIGHTNESS</small><output>85%</output></div>
        </div>
        <div class="display-bay">${display()}</div>
      </div>
      <div class="deck-edge"></div>
    </div>`,
  connect: page => {
    const input = page.querySelector('.tuner input')
    const adjust = () => {
      page.style.setProperty('--level', input.value+'%')
      page.style.setProperty('--turn', ((input.valueAsNumber-65)*3.6)+'deg')
      page.querySelector('output').value = input.value+'%'
    }
    // WebKit does not always focus a range control when it is clicked.
    input.onclick = () => input.focus({preventScroll:true})
    input.oninput = adjust
    adjust()
  },
  story: () => duo('Keep your levels in sight.', 'Use the touchscreen to adjust audio sources in OBS Studio. Keep the mixer handy while you record or stream.', 'Explore audio controls','/obs-studio','audio'),
  close:'Plug in and pair up.'
}

// Original vector character. Separate paths allow the hand to wave without moving the face.
const pal = `<svg viewBox="0 0 500 490" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
  <ellipse cx="247" cy="461" rx="166" ry="10" fill="currentColor" stroke="none"/>
  <g stroke-width="24">
    <path d="M201 258Q218 336 129 386M269 263Q275 315 365 350"/>
    <path d="M151 176Q34 174 71 256"/>
  </g>
  <g fill="#fff8e9">
    <path d="M90 233Q39 232 42 266Q42 287 62 295Q94 312 108 286Q131 279 120 254Q108 228 90 233Z"/>
    <path d="M68 267Q100 251 108 286M92 267L95 280M68 287L67 279"/>
    <path d="M39 254Q61 236 99 238Q107 234 99 221Q83 205 39 237Q30 246 39 254Z"/>
  </g>
  <g class="wave">
    <path d="M325 181Q400 257 431 140" stroke-width="23"/>
    <g fill="#fff8e9" transform="rotate(12 427 112)">
      <path d="M405 149Q379 137 368 106Q358 85 369 82Q384 76 397 98L379 50Q374 32 386 29Q401 26 415 73L410 24Q408 8 423 8Q439 8 439 70L449 37Q456 20 468 27Q481 34 465 87Q485 55 496 74Q501 84 480 114Q469 139 449 150Z"/>
      <path d="M398 98Q423 89 438 105M420 97Q409 107 411 121" stroke-width="5"/>
      <path d="M394 139Q423 146 454 138Q468 139 462 154Q458 168 408 162Q388 159 394 139Z"/>
    </g>
  </g>
  <g fill="var(--shell)" transform="rotate(-8 242 180)">
    <rect x="113" y="57" width="240" height="232" rx="37" fill="var(--edge)"/>
    <path d="M122 104h20m-20 16h20m-20 16h20" stroke-width="5"/>
    <rect x="139" y="57" width="224" height="232" rx="34"/>
    <rect x="155" y="75" width="192" height="189" rx="24" fill="#fff6d6"/>
    <path d="M324 277H306" stroke-width="6"/>
    <path d="M171 113V99Q171 89 182 89H206" stroke="white" stroke-width="7"/>
    <g fill="currentColor">
      <ellipse cx="215" cy="147" rx="14" ry="37"/>
      <ellipse class="blink" cx="290" cy="147" rx="14" ry="37"/>
      <path d="M211 197Q252 217 299 193Q284 237 250 236Q224 235 211 197Z"/>
    </g>
    <path d="M235 226Q251 210 273 224Q254 241 235 226" fill="#fb6546" stroke="none"/>
    <path d="M203 200 213 191M294 190 305 196" stroke-width="5"/>
    <path d="M179 181h15m111 0h15" stroke-width="10" stroke="#ff875f"/>
  </g>
  <g transform="translate(0 -12) rotate(13 124 389)">
    <path fill="var(--shoe)" d="M49 417Q55 377 103 375L113 357Q142 352 161 383Q163 427 199 430L198 446H56Q45 441 49 417Z"/>
    <path fill="#fff8e9" d="M49 417Q55 379 101 376Q126 390 121 420ZM49 413Q107 424 170 417L178 435L198 430Q236 423 244 446Q202 462 148 450L53 440Q41 437 49 413Z"/>
    <path d="m120 370 14 14m-7-23 17 13" stroke-width="5"/>
  </g>
  <g transform="translate(-6 4) rotate(-34 374 358)">
    <path fill="var(--shoe)" d="M311 361 346 313Q356 305 379 326L428 329Q452 330 456 374Q385 393 314 381Z"/>
    <path fill="#fff8e9" d="M417 329Q403 343 404 377L456 374Q459 322 417 329ZM312 371Q392 387 456 362Q471 356 472 384Q443 405 317 395Q303 391 312 371Z"/>
    <path d="m376 325-6 17m23-15-5 17m-41 6h-7" stroke-width="5"/>
  </g>
  <path d="M90 104 56 80m26 43-53-9m54 29-23 9M36 342l-13 4m58-23-26 10m359-104 21-10m-11 36 33-4" stroke-width="6"/>
  <path d="m74 38 8 18 17 6-17 6-8 17-6-17-17-6 17-6Zm363 200 6 18 20 7-20 6-6 20-8-20-18-6 18-7Z" fill="#fff8e9" stroke-width="4"/>
</svg>`
function waveToPal(character) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  character.querySelector('.wave').animate(
    [{rotate:'0deg'},{rotate:'-24deg'},{rotate:'6deg'},{rotate:'-12deg'},{rotate:'0deg'}],
    {duration:600,easing:'ease-in-out',id:'toon'})
}
function connectPal(character) {
  character.onclick = () => {
    character.classList.toggle('winking')
    waveToPal(character)
  }
}
const highFive = {
  id:'pal', name:'Tap Pal', summary:'A cheerful little touchscreen with a high five to give.',
  hero: () => `${nav('Get started','Meet your pal')}
    <h1>Tap. <span>Done.</span></h1>
    <button class="mascot" aria-label="High five the touchscreen">${pal}</button>
    <div class="pal-copy">
      <p>Give your favourite shortcuts a button of their own. <br>A little touchscreen for Mac and Windows.</p>
      ${getStarted('Set up your screen')}
    </div>
    <div class="chequers"></div>`,
  connect: page => connectPal(page.querySelector('.mascot')),
  story: () => duo('A helping hand.', 'Give the shortcuts you forget a place you can see. Bring up search in Slack or start a new message with one tap.', 'See how shortcuts work','/mac-controls/shortcuts','slack'),
  close:'Make room for a new friend.'
}

const editions = [afterglow, highFive, station, scrapbook, stereo]
