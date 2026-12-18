// Show the same hardware doing different jobs, using photographs from the guides.
const deskViews = [
  {
    key:'desk', name:'Apps', task:'Launch your favourites',
    copy:'Open apps, search Slack or record in OBS with a tap on a 4-inch touchscreen. EspDesktop is free for Mac and Windows.'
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

const deskControl = {
  id:'desk', name:'Desk Control',
  summary:'A £20 touchscreen in use. Choose an activity to see the controls on the desk.',
  hero:()=>`<header class="top">
      ${mark}
      <nav>${link('Which screen?',guide)}${btn('Setup','setup')}${btn('FAQ','questions')}</nav>
      ${link('Get the free app '+more,'/download','nav-cta')}
    </header>
    <div class="desk-pitch">
      <h1>Put your <br>shortcuts on <br><em>a <span>£20</span> screen.</em></h1>
      <p aria-live="polite">${deskViews[0].copy}</p>
      ${actions(btn('What you need','story','cta'))}
    </div>
    <figure class="desk-shot" data-view="desk">${photo('desk')}</figure>
    <div class="desk-views" role="group" aria-label="See the screen in use">
      ${deskViews.map(({key,name,task},i)=>`<button aria-pressed="${i===0}" aria-label="${name} — ${task}">
        <span aria-hidden="true">${photo(key)}</span>
        <span><strong>${name}</strong><span>${task}</span></span>
      </button>`).join('')}
    </div>`,
  connect:page=>{
    const shot = page.querySelector('.desk-shot')
    const description = page.querySelector('.desk-pitch p')
    const choices = page.querySelectorAll('.desk-views button')
    choices.forEach((button,i) => button.onclick = () => {
      const {key,copy} = deskViews[i]
      if (shot.dataset.view === key) return
      shot.dataset.view = key
      shot.innerHTML = photo(key)
      description.textContent = copy
      choices.forEach(choice=>pressed(choice,choice===button))
    })
  },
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
