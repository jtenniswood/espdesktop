// Show the same hardware doing different jobs, using photographs from the guides.
const deskViews = [
  {
    key:'desk', name:'Apps', task:'Launch your favourites',
    copy:'Open apps, search Slack or record in OBS with a tap on a 4‑inch touchscreen. EspDesktop is free for Mac and Windows.'
  },
  {
    key:'slack', name:'Slack', task:'Jump to unread messages',
    copy:'Switch to Slack and the screen can show your shortcuts. Tap All Unread to catch up or New Message to start a conversation.'
  },
  {
    key:'obs', name:'OBS Studio', task:'Start a recording',
    copy:'Keep your slides on screen. Tap Record on your desk to start and stop a recording while OBS stays in the background.'
  },
  {
    key:'audio', name:'Audio', task:'Adjust your microphone',
    copy:'Keep the OBS mixer on your desk. Slide a finger to change your microphone level or tap to mute it while you stream.'
  }
]

// Match the docs' GitHubStars badge. Only request the count when Folio is opened.
const githubRepo = 'jtenniswood/espdesktop'
const githubStars = `<a class="github-stars" href="https://github.com/${githubRepo}" target="_blank"
    rel="noopener noreferrer" aria-label="Star EspDesktop on GitHub" title="Star EspDesktop on GitHub">
  <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
    <path d="m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5Z"/>
  </svg>
  <span>Star</span><span class="star-count" hidden></span>
</a>`

let starRequest
async function fetchStars() {
  const response = await fetch(`https://api.github.com/repos/${githubRepo}`, {
    headers: { Accept:'application/vnd.github+json' }
  })
  if (!response.ok) return
  const {stargazers_count} = await response.json()
  if (Number.isSafeInteger(stargazers_count) && stargazers_count >= 0) return stargazers_count
}

async function showStars(badge) {
  starRequest ??= fetchStars().catch(() => undefined)
  const count = await starRequest
  if (count == null) {
    // Keep a working link when offline or rate-limited. Retry on the next visit.
    starRequest = undefined
    return
  }
  const label = badge.querySelector('.star-count')
  label.textContent = count.toLocaleString('en', {notation:'compact'})
  label.hidden = false
  badge.title = `Star EspDesktop on GitHub · ${count.toLocaleString('en')} ${count === 1 ? 'star' : 'stars'}`
  badge.setAttribute('aria-label', badge.title)
}

const deskControl = {
  id:'desk', name:'Desk Control',
  summary:'A £20 touchscreen in use. Choose an activity to see the controls on the desk.',
  hero:(extraNav = '')=>`<header class="top">
      <nav>${link('Which screen?',guide)}${btn('Setup','setup')}${btn('FAQ','questions')}</nav>
      ${extraNav}
      ${link('Get the free app '+more,'/download','nav-cta')}
    </header>
    <div class="desk-pitch">
      <h1><span>Put your <br>shortcuts on </span><br><em>a <span>£20</span> screen.</em></h1>
      <div class="desk-descriptions">
        ${deskViews.map(({copy},i)=>`<p aria-hidden="${i!==0}">${copy}</p>`).join('')}
      </div>
      ${actions(btn('What you need','story','cta'))}
    </div>
    <figure class="desk-shot" data-view="desk">${photo('desk')}</figure>
    <div class="desk-controls">
      <button class="desk-playback" aria-label="Pause examples"></button>
      <div class="desk-views" role="group" aria-label="See the screen in use">
        ${deskViews.map(({key,name,task},i)=>`<button aria-pressed="${i===0}" aria-label="${name} — ${task}">
          <span aria-hidden="true">${photo(key)}</span>
          <span><strong>${name}</strong><span>${task}</span></span>
          <i class="desk-progress" aria-hidden="true"></i>
        </button>`).join('')}
      </div>
    </div>`,
  connect:connectDeskExamples,
  story:()=>`<section class="story" tabindex="-1">
    <div>
      <h2>What you need</h2>
      <p>Start with the 4-inch Guition touchscreen. Connect it over USB to install EspDesktop, then pair it with your computer over Wi-Fi.</p>
      <dl>
        <div><dt>Guition ESP32-S3 4848S040</dt><dd>About £20 / $26</dd></div>
        <div><dt>Display firmware</dt><dd>Free</dd></div>
        <div><dt>Mac or Windows app</dt><dd>Free</dd></div>
      </dl>
      <p class="desk-note">Screen prices vary by seller and shipping. You’ll also need a USB-C data cable and 2.4 GHz Wi-Fi for setup.</p>
      ${link('Where to buy the screen '+more,guide+'#where-to-buy','cta')}
    </div>
    ${photo('pairing')}
  </section>`,
  close:'From box to desk'
}

// Keep the same content, tour and launcher while comparing five hero compositions.
const deskLayouts = [
  {id:'folio', name:'Folio', hero:()=>deskControl.hero(githubStars), summary:'Instrument Serif · A full-height photograph and an italic price.'},
  {id:'press', name:'Press', summary:'Anton · A condensed poster in cobalt and yellow.'},
  {id:'switchboard', name:'Switchboard', summary:'Space Grotesk · A wide headline with a playlist of shortcuts beside the screen.'},
  {id:'bench', name:'Bench', summary:'IBM Plex Mono · A hardware catalogue with numbered controls.'},
  {id:'vista', name:'Vista', summary:'Fraunces · A centre-stage screen framed by soft italic type.'}
].map(layout => ({ ...deskControl, ...layout, classes:'desk variation' }))

// One animation drives both the time indicator and the next photograph.
function connectDeskExamples(page) {
  const badge = page.querySelector('.github-stars')
  if (badge) showStars(badge)

  const shot = page.querySelector('.desk-shot')
  const captions = page.querySelectorAll('.desk-pitch p')
  const choices = page.querySelectorAll('.desk-views button')
  const toggle = page.querySelector('.desk-playback')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let current = 0
  let paused = reduced.matches
  let visible = false
  let progress

  function syncPlayback() {
    if (paused || !visible || document.hidden) {
      progress?.pause()
      return
    }
    if (progress) {
      progress.play()
      return
    }
    progress = choices[current].querySelector('.desk-progress').animate(
      {transform:['scaleX(0)','scaleX(1)']}, {duration:7000}
    )
    progress.onfinish = () => select((current + 1) % choices.length)
  }

  function select(index) {
    progress?.cancel()
    progress = null
    current = index
    const {key} = deskViews[index]
    if (shot.dataset.view !== key) {
      shot.dataset.view = key
      shot.innerHTML = photo(key)
      choices.forEach((button,i) => pressed(button,i === index))
      captions.forEach((caption,i) => caption.setAttribute('aria-hidden',i !== index))
    }
    syncPlayback()
  }

  function setPaused(value) {
    paused = value
    toggle.dataset.paused = String(paused)
    toggle.title = paused ? 'Play examples' : 'Pause examples'
    toggle.setAttribute('aria-label',toggle.title)
    syncPlayback()
  }

  choices.forEach((button,i) => button.onclick = () => select(i))
  toggle.onclick = () => setPaused(!paused)
  setPaused(paused)
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    syncPlayback()
  })
  visibility.observe(page.querySelector('.hero'))
  const motionChanged = () => { if (reduced.matches) setPaused(true) }
  reduced.addEventListener('change',motionChanged)
  document.addEventListener('visibilitychange',syncPlayback)
  return () => {
    visibility.disconnect()
    reduced.removeEventListener('change',motionChanged)
    document.removeEventListener('visibilitychange',syncPlayback)
    progress?.cancel()
  }
}
