// All five illustrations use the same 600 × 540 stage around an unobstructed launcher.
function ink(drawing, layer='') {
  return `<svg class="toon-art ${layer}" aria-hidden="true" viewBox="0 0 600 540" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${drawing}</svg>`
}
function twinkle(x,y,s,fill='#fff7ce') {
  return `<path transform="translate(${x} ${y}) scale(${s})" d="M0-25Q3-3 20 0Q3 3 0 25Q-3 3-20 0Q-3-3 0-25Z" fill="${fill}" stroke-width="3"/>`
}
function toonScene(back, front='') {
  return `<div class="toon-scene">
    ${back}
    <div class="toon-device">
      ${display(apps.map(app=>`<button aria-label="${app}" data-cheer="${app}">${appIcon(app)}</button>`).join(''))}
    </div>
    ${front}
    <output class="toon-response"></output>
  </div>`
}

// Each tile gives visual feedback only. The launcher below the story remains independent.
function react(page) {
  const scene = page.querySelector('.toon-scene')
  const response = scene.querySelector('.toon-response')
  const score = scene.querySelector('.score')
  const hit = scene.querySelector('.sound')
  let taps = 0
  scene.onclick = event => {
    const key = event.target.closest('[data-cheer]')
    if (!key) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    taps++
    if (score) score.textContent = String(taps * 100).padStart(5,'0')
    if (hit) hit.textContent = ['POW!', 'BAM!', 'ZAP!'][taps % 3]
    response.textContent = key.dataset.cheer + (score ? ' +100' : '!')
    for (const animation of scene.getAnimations({subtree:true})) {
      if (animation.id === 'toon') animation.cancel()
    }
    response.animate([{opacity:1,offset:0},{opacity:1,offset:.75},{opacity:0}],{duration:950,id:'toon'})
    if (reduced) return
    const play = (selector,frames,duration=500) => {
      for (const el of scene.querySelectorAll(selector)) {
        el.animate(frames,{id:'toon',duration,easing:'ease-out'})
      }
    }
    key.querySelector('img').animate({scale:[1,.78,1.1,1]}, {duration:300,id:'toon'})
    play('.dash-hand',{rotate:['0deg','-25deg','12deg','-16deg','0deg']},650)
    play('.wing',{rotate:['0deg','-22deg','12deg','-15deg','0deg']})
    play('.sound, .burst',{scale:[1,.85,1.09,1]},350)
    play('.cat-sleep',{opacity:[1,0,0,0,1]},1150)
    play('.cat-alert',{opacity:[0,1,1,1,0]},1150)
    play('.cat-tail',{rotate:['0deg','-7deg','2deg','0deg']},740)
    play('.coin',{translate:['0 0','0 -45px','0 0'],scale:['1 1','.2 1','1 1']},450)
  }
}

// 16. A walking display. The eyes sit on the rim so every app stays visible.
const runner = ink(`
  <ellipse cx="301" cy="516" rx="185" ry="10" fill="currentColor" stroke="none"/>
  <g stroke-width="22"><path d="M216 410Q208 482 145 478M342 409Q344 483 431 464M142 225Q17 230 56 334M436 275Q540 328 550 177"/></g>
  <g fill="#fff8e7">
    <path d="M31 323C7 332 7 377 36 386C49 393 75 389 76 374C97 377 106 349 84 331Q63 305 31 323Z"/>
    <path d="M45 347Q72 342 76 374M31 370L34 383M50 368L55 387" stroke-width="4"/>
    <path d="M31 333Q13 317 28 309Q55 310 69 296C86 293 96 317 76 321Q57 336 31 333Z"/>
    <g class="dash-hand">
      <path d="M532 185Q497 175 494 139C493 119 509 120 517 137L507 95C505 81 522 77 527 92L537 125L537 81C538 64 557 66 557 80L557 123L570 91C576 77 592 85 587 100L577 138C592 115 606 132 594 149Q580 183 557 186Z"/>
      <path d="M517 137Q546 128 558 144M542 136Q527 142 532 157" stroke-width="4"/>
      <path d="M523 178Q537 184 566 176Q579 176 573 192Q546 205 518 192Q511 183 523 178Z"/>
    </g>
  </g>
  <g fill="#ff6639">
    <g transform="rotate(11 131 478)">
      <path d="M56 487Q59 460 113 459L119 445Q149 441 169 462L182 493L61 500Z"/>
      <path d="M56 487Q62 464 98 460Q119 475 114 495ZM54 487L182 488L185 502Q121 514 54 503Z" fill="#fff8e7"/>
      <path d="m114 456 10 9m5-16 10 10"/>
    </g>
    <g transform="rotate(-28 465 465)">
      <path d="M398 476L411 440Q421 429 439 445L470 440Q525 425 533 469L507 485L411 487Z"/>
      <path d="M489 438Q528 432 533 469L491 472Q473 455 489 438ZM396 470Q465 479 533 461L538 477Q461 500 396 486Z" fill="#fff8e7"/>
      <path d="m448 442-5 13m20-14-5 11"/>
    </g>
  </g>
  <g transform="translate(0 -9) rotate(-6 290 64)">
    <g fill="#fff9ed"><ellipse cx="256" cy="52" rx="38" ry="42"/><ellipse cx="325" cy="49" rx="37" ry="44"/></g>
    <g fill="currentColor"><ellipse cx="243" cy="54" rx="12" ry="23"/><ellipse cx="315" cy="52" rx="12" ry="23"/></g>
    <path stroke="white" stroke-width="7" d="M241 39h1m70-2h1"/>
  </g>
  <path d="M115 160H57m49 23H23m75 20H69m434-108-14-18m20 4-6-23m-4 347 30 8m-24-32 47-2" stroke-width="6"/>
  ${twinkle(79,94,1.35)}${twinkle(542,341,1,'#ffef65')}${twinkle(170,47,.8)}
`)
const dash = {
  id:'dash', name:'Tap Dash', summary:'Tap a tile and the panel waves back.',
  hero:()=>`${nav('Set up','Shortcuts')}
    <h1>Tap it.<br><em>Run it.</em></h1>
    ${toonScene(runner)}
    <div class="toon-copy">
      <p>Your apps, folders and shortcuts on a speedy little touchscreen for Mac and Windows.</p>
      ${getStarted('Get started')}
    </div><div class="chequers"></div>`,
  story:()=>duo('Always a step ahead.', 'When you switch to Slack, your panel can bring up buttons for search, new messages and unread chats.', 'Explore shortcuts','/mac-controls/shortcuts','slack'),
  close:'Off to the races.'
}

// 17. A pair of mirrored wings and a hand-drawn cloud bank.
const wing = `<g class="wing" fill="#fffdf6">
  <path d="M136 337Q68 354 37 310Q26 288 47 291Q6 269 12 239Q17 221 33 235C13 208 18 159 42 174C64 201 98 208 138 225Z"/>
  <path d="M33 235Q58 254 80 254M47 291Q67 298 85 293" stroke-width="4"/>
  <path d="M106 317Q69 331 52 307Q80 318 104 295" fill="#bfdbfc" stroke="none"/>
</g>`
const flying = ink(`
  ${wing}<g transform="translate(600 0) scale(-1 1)">${wing}</g>
  <g transform="translate(0 -12) rotate(-7 300 45)">
    <ellipse cx="300" cy="39" rx="111" ry="21" stroke="#1e397b" stroke-width="19"/>
    <ellipse cx="300" cy="39" rx="111" ry="21" stroke="#ffdc4c" stroke-width="11"/>
    <path d="M198 39Q199 29 263 23" stroke="white" stroke-width="4"/>
  </g>
  ${twinkle(75,100,1.2,'#ffeb63')}${twinkle(508,84,.86)}${twinkle(567,357,1.21,'#fff254')}${twinkle(82,426,.84)}
`)
function puff(x,y,size) {
  return `<g transform="translate(${x} ${y}) scale(${size})">
    <path fill="#fffdf9" d="M48 101C-12 103-13 36 36 39C49-17 129-13 135 39C193 27 197 104 146 101Z"/>
    <g stroke="#2c4684" stroke-width="5" stroke-linecap="round">
      <path d="M67 50v9m42-9v9M81 60q7 12 15 0" fill="none"/>
      <path d="M54 67h8m51 0h8" stroke="#ffabb8" stroke-width="8"/>
    </g>
  </g>`
}
const clouds = `<svg class="clouds" viewBox="0 0 1000 620" aria-hidden="true" preserveAspectRatio="none">
  <g fill="none" stroke-width="21">
    ${['#fb8284','#ffbd60','#ffeb80','#73daba','#8998ff'].map((c,i)=>`<path d="M${18+21*i} 606a${488-21*i} 460 0 0 1 ${976-42*i} 0" stroke="${c}"/>`).join('')}
  </g>
  <path fill="#daf4ff" d="M0 452Q50 412 111 460Q160 389 247 434Q284 367 410 448L620 483Q734 367 786 441Q854 371 929 446Q952 415 1000 401V620H0Z"/>
  <path fill="#fffdf9" d="M0 466Q64 426 133 490Q192 431 245 468Q311 452 367 486L694 488Q766 422 821 482Q923 435 947 478Q968 448 1000 450V620H0Z"/>
  ${puff(48,90,.63)}${puff(802,111,.52)}${puff(105,427,.71)}${puff(798,412,.8)}
</svg>`
const cloud = {
  id:'cloud', name:'Cloud Nine', summary:'A winged panel floats above a rainbow. Tap to flap.',
  hero:()=>`${clouds}${nav('Get started','How it works')}
    <h1>Tap <em>happy.</em></h1>
    ${toonScene(flying)}
    <div class="toon-copy">
      <p>Give your favourite apps a little touchscreen of their own. For Mac and Windows.</p>
      ${getStarted('Set up your screen')}
    </div>`,
  story:()=>duo('Give your mouse a rest.', 'Put the apps, websites and folders you use most on the panel. Arrange your tiles in the browser and save the layout to your screen.', 'Explore the editor','/features/home','desk'),
  close:'Three little steps.'
}

// 18. A screen leaping out of a comic frame.
const impact = ink(`
  <g class="burst" fill="#ff5032">
    <path d="M25 276 65 256 6 207 99 201 32 76 167 109 139 1 233 87 268-12 340 93 427 10 412 100 551 47 487 163 615 189 536 253 608 307 496 327 567 455 439 395 453 537 355 457 311 567 238 465 159 533 159 441 31 492 99 366-19 353 58 319Z"/>
    <path d="M48 308 123 248 61 226 158 203 91 124 214 158 175 56 293 113 356 5 379 140 492 102 456 226 574 211 505 268 575 296 456 341 511 410 397 381 409 490 325 420 273 521 218 425 86 460 153 338Z" fill="#ffde36"/>
  </g>
  <g fill="#ffea4d">
    <path d="m102 43 8 20 22 1-16 14 6 21-20-11-20 11 6-21-17-14 23-1Z"/>
    <path d="m536 358 11 21 26-1-18 18 6 25-23-13-21 14 3-25-18-16 26-2Z"/>
  </g>
  <path stroke="#fff7dc" stroke-width="8" d="M31 157 98 190M42 119l54 59m370 252 47 58m-37-71 65 39"/>
  <path d="M16 426q-28-41 17-51-15-40 32-42 4-39 37-26l55 63-60 72q-34 20-58 3" fill="#fff9ed"/>
`)
const pow = {
  id:'pow', name:'Kapow!', summary:'Tap a tile for a comic-book burst of POW!, BAM! or ZAP!',
  hero:()=>`${nav('Get started','Superpowers')}
    <h1>One tap.<br><em>That’s it!</em></h1>
    ${toonScene(impact,'<strong class="sound" aria-hidden="true">POW!</strong>')}
    <div class="toon-copy">
      <p>Turn tricky key combinations into big, friendly buttons on a 4-inch touchscreen for your Mac or PC.</p>
      ${getStarted('Get the panel')}
    </div>`,
  story:()=>duo('Three keys. One finger.', 'Make a tile for a keyboard shortcut. Tap it to take a screenshot, lock your Mac or jump straight into a search.', 'Build a shortcut','/mac-controls/shortcuts','slack'),
  close:'Assemble your kit.'
}

// 19. A sleepy tabby peeks over the top bezel.
const tabby = ink(`
  <ellipse cx="309" cy="508" rx="244" ry="15" fill="#0b0924" stroke="none"/>
  <g class="cat-tail">
    <path d="M459 459Q585 447 539 331C509 264 590 276 563 220" stroke-width="51"/>
    <path d="M459 459Q585 447 539 331C509 264 590 276 563 220" stroke="#ffae5f" stroke-width="40"/>
    <path d="m517 406 26 11m-12-49 32-6m-44-50 28 1m4-68 27 13" stroke="#df6c40" stroke-width="13"/>
  </g>
  <g fill="#ffad5d">
    <path d="M151 175Q142 124 182 83Q179 53 188 9Q193-7 246 40Q299 22 350 39Q416-3 418 15L419 88Q458 125 439 166Z"/>
    <path d="M194 68 196 22 230 46ZM369 46 406 25 406 70Z" stroke="none" fill="#ff8493"/>
    <path d="M263 38Q275 98 278 35M290 34Q296 110 306 34M318 33Q323 94 333 38" stroke="none" fill="#c7562a"/>
    <ellipse cx="300" cy="122" rx="70" ry="35" fill="#fff5d5" stroke="none"/>
    <path d="M291 87Q302 81 311 87L301 94Z" fill="currentColor" stroke-width="3"/>
    <path d="M300 94Q292 105 279 97M301 94Q310 106 323 97" stroke-width="4"/>
    <path d="M177 98 145 84M175 108 134 104M424 99l41-8m-41 21 35 2"/>
    <path d="M208 97h16m152 0h16" stroke="#ff7475" stroke-width="10"/>
    <path class="cat-sleep" d="M220 76q17 24 35 1m90 0q18 24 35 0" fill="none" stroke-width="7"/>
    <g class="cat-alert" fill="currentColor">
      <ellipse cx="238" cy="78" rx="10" ry="16"/><ellipse cx="363" cy="78" rx="10" ry="16"/>
      <path stroke="white" stroke-width="6" d="M234 74h1m123 0h1"/>
    </g>
  </g>
  <g class="cat-sleep" fill="#ffe594" stroke="none" font-family="Georgia,serif" font-size="32" font-weight="bold">
    <text x="444" y="80" transform="rotate(14 444 80)">z</text><text x="471" y="60" font-size="42" transform="rotate(-12 471 60)">z</text><text x="502" y="39" font-size="49">Z</text>
  </g>
  ${twinkle(94,59,1.2,'#ffdd78')}${twinkle(66,176,.72)}${twinkle(552,149,1.6,'#ffc680')}${twinkle(40,386,1.2,'#ffdd78')}
`)
const littlePaws = ink([170,421].map(x=>`<g transform="translate(${x} 116)">
  <path d="M-31-5Q-28-34-4-30Q23-33 31-11Q39 14 18 14Q9 21 0 14Q-11 21-18 14Q-35 16-31-5Z" fill="#ffedc6"/>
  <path d="M-12 15V3M10 15V3" stroke-width="4"/>
</g>`).join(''),'in-front')
const paws = {
  id:'paws', name:'Paws Off', summary:'A tabby naps on the bezel. Tap an app to wake it up.',
  hero:()=>`${nav('Get started','What it does')}
    <div class="cat-moon" aria-hidden="true"></div>
    <h1>Paws off<br><em>the keys.</em></h1>
    ${toonScene(tabby,littlePaws)}
    <div class="toon-copy">
      <p>Cat on your keyboard? Open apps and run shortcuts from a little touchscreen for Mac and Windows.</p>
      ${getStarted('Set up your panel')}
    </div>`,
  story:()=>duo('No keyboard required.', 'Open your project folder, check your calendar or launch an app from a tile beside your keyboard.', 'Choose your controls','/mac-controls/apps','desk'),
  close:'Settle in.'
}

// 20. Draw the arcade lettering from a five-column pixel alphabet.
const glyphs = {
  P:[30,17,17,30,16,16,16], O:[14,17,17,17,17,17,14], W:[17,17,17,21,21,21,10],
  E:[31,16,16,30,16,16,31], R:[30,17,17,30,20,18,17], U:[17,17,17,17,17,17,14], '!':[4,4,4,4,4,0,4]
}
function pixels(word) {
  let path = ''
  for (const [i,letter] of [...word].entries()) {
    glyphs[letter].forEach((bits,y)=>{
      for (let x=0;x<5;x++) if (bits & (16>>x)) path+=`M${i*6+x} ${y}h1v1h-1Z`
    })
  }
  return `<svg viewBox="0 0 ${word.length*6-1} 7" aria-hidden="true" shape-rendering="crispEdges"><path d="${path}" fill="currentColor"/></svg>`
}
const coin = (x,y) => `<g transform="translate(${x} ${y})"><g class="coin">
  <path fill="#ffc72f" d="M-12-24H12V-18H19V18H12V24H-12V18H-19V-18H-12Z"/>
  <path stroke="#fff27c" stroke-width="6" d="M-10 10V-12H4"/>
  <path stroke="#f37e26" d="M7-10V10H1"/>
</g></g>`
const arcade = ink(`
  <g stroke-linejoin="miter" stroke-linecap="butt">
    <path d="M64 478H539V514H64Z" fill="#9165d2"/>
    <path d="M64 473H539V490H64Z" fill="#ffe096"/>
    <path d="M74 482H528" stroke="white" stroke-width="4"/>
    ${coin(55,135)}${coin(529,83)}${coin(549,148)}
    <path d="M37 331v44m-20-22h40m484-92v29m-13-14h27M121 32v33m-15-17h30" stroke="#fff89b" stroke-width="8"/>
  </g>`)
function skyline() {
  const puffs = [[-5,31],[134,22],[251,73],[23,89],[167,81]]
  return `<svg viewBox="0 0 320 200" preserveAspectRatio="none" class="bonus-sky" shape-rendering="crispEdges" aria-hidden="true">
    ${puffs.map(([x,y])=>`<path transform="translate(${x} ${y})" fill="#efffff" d="M0 20V14H6V10H13V4H18V0H33V4H38V11H45V15H51V20Z"/>`).join('')}
    <path fill="#5c93ea" d="M0 110H12V126H29V138H43V156H64V139H74V120H87V128H94V151H133V132H147V119H163V129H179V158H267V149H284V141H296V127H303V115H312V127H320V200H0Z"/>
    <path fill="#195eb3" d="M0 146h10v8h12v9h22v6h78v-12h24v-11h12v12h20v10h99v-16h20v-12h11v-8h12v68H0Z"/>
    ${[0,26,45,70,91,121,161,183,211,239,275,295].map((x,i)=>`<g transform="translate(${x} ${[163,172,166,159][i%4]})"><path fill="#154553" d="M0 28V9H5V4H11V0H24V5H30V12H36V28Z"/><path fill="#31b88f" d="M2 22V10H7V6H12V2H23V7H28V13H34V24Z"/><path fill="#9af164" d="M6 10H12V6H20V9H14V13H6Z"/></g>`).join('')}
    <path fill="#6eea60" stroke="#16204f" stroke-width="2" d="M-2 181H322V197H-2Z"/>
    <path fill="#d3986a" d="M0 189H320V200H0Z"/>
    <path stroke="#723641" stroke-width="2" d="M0 189H320"/>
    <path stroke="#9d5341" stroke-dasharray="6 7" stroke-width="4" d="M0 193H320M6 198H320"/>
    <path stroke="#ceff72" stroke-width="2" d="M0 183H320"/>
  </svg>`
}
const bonus = {
  id:'bonus', name:'Bonus Level', summary:'Collect a hundred points with each tap in a pixel landscape.',
  hero:()=>`${skyline()}${nav('Start','Controls')}
    <h1><span>Power <em>up!</em></span>${pixels('POWER')}${pixels('UP!')}</h1>
    ${toonScene(arcade,'<div class="points">SCORE <b class="score">00000</b></div>')}
    <div class="toon-copy">
      <p>Give your desk nine big buttons for apps, folders and shortcuts. Just add a 4-inch touchscreen and a Mac or PC.</p>
      ${getStarted('Press start')}
    </div>`,
  story:()=>duo('Ready to stream?', 'Change scenes, check your audio or start a recording in OBS Studio from your desk.', 'Explore OBS controls','/obs-studio','obs'),
  close:'Player one, ready?'
}

const cartoons = [dash, cloud, pow, paws, bonus].map(concept=>({...concept, connect:react}))
