const $ = selector => document.querySelector(selector)
const stage = $('#stage')
const grid = $('#grid')
const favourite = $('#favourite')
const phone = $('#phone')
const reader = $('#reader')
const overview = $('#overview')
let current = -1
const collections = new Map([['new', editions], ['cartoons', cartoons], ['layouts', deskLayouts]])
concepts.push(...editions, ...cartoons, deskControl, ...deskLayouts)
function collectionFor(id) {
  for (const [key, list] of collections) {
    if (list.some(c=>c.id === id)) return key
  }
  return 'all'
}
let filter = collectionFor(location.hash.slice(1).split('/')[0])
let savedY = 0
const picks = new Set()
const storageKey = 'espdesktop-homepage-favourites'
try {
  for (const id of JSON.parse(localStorage.getItem(storageKey) || '[]')) {
    if (concepts.some(c => c.id === id)) picks.add(id)
  }
} catch { /* A private file preview may have no storage. */ }

$('#back').innerHTML = icon('grid') + '<span>Gallery</span>'
$('#prev').innerHTML = icon('left')
$('#next').innerHTML = icon('right')
favourite.innerHTML = icon('star')
phone.innerHTML = icon('phone') + '<span>Phone</span>'
const pressed = (el, value) => el.setAttribute('aria-pressed', String(value))
const resize = new ResizeObserver(entries => {
  for (const {target,contentRect} of entries) {
    target.firstElementChild.style.transform = `scale(${contentRect.width/1360})`
  }
})
const cards = concepts.map((c,i)=>{
  const card = document.createElement('section')
  card.innerHTML = `<div class="snapshot">
      <div inert aria-hidden="true" class="sheet">${render(c,true)}</div>
      <a href="#${c.id}" tabindex="-1" aria-hidden="true"></a></div>
    <div class="caption"><a href="#${c.id}"><b>${num(i+1)}</b>${c.name}${icon('northeast')}</a>
    <button class="pick" aria-label="Favourite ${c.name}">${icon('star')}</button></div>
    <p>${c.summary}</p>`
  card.querySelector('.pick').onclick = () => togglePick(i)
  grid.append(card)
  resize.observe(card.firstElementChild)
  return card
})
function visible(c) {
  if (collections.has(filter)) return collections.get(filter).includes(c)
  if (filter === 'saved') return picks.has(c.id)
  return true
}
function updatePicks() {
  $('#saved span').textContent = picks.size
  pressed($('#saved'), filter === 'saved')
  pressed($('#everything'), filter === 'all')
  pressed($('#latest'), filter === 'new')
  pressed($('#layout-filter'), filter === 'layouts')
  pressed($('#cartoons'), filter === 'cartoons')
  $('#empty').hidden = filter !== 'saved' || picks.size > 0
  grid.classList.toggle('latest', collections.has(filter))
  const titles = { layouts:'Five desk layouts', cartoons:'Five cartoon concepts', new:'Concepts 11–15', saved:'Favourites' }
  $('.intro h1').textContent = titles[filter] || 'Twenty-six homepage concepts'
  const hints = {
    layouts:'Open a layout and use the arrows to compare all five headline fonts.',
    cartoons:'Open a design and tap an app on the big screen to see how it reacts.'
  }
  $('.intro p').textContent = hints[filter] || 'Open a design to try it. Compare the layouts with EspDesktop’s original type and colours.'
  cards.forEach((card,i)=>{
    const chosen = picks.has(concepts[i].id)
    card.hidden = !visible(concepts[i])
    pressed(card.querySelector('.pick'), chosen)
  })
  if (current >= 0) pressed(favourite,picks.has(concepts[current].id))
}
function togglePick(i) {
  const id = concepts[i].id
  if (picks.has(id)) picks.delete(id)
  else picks.add(id)
  updatePicks()
  try { localStorage.setItem(storageKey,JSON.stringify([...picks])) } catch {}
}
$('#layout-filter').onclick = () => { location.hash = conceptHash('layouts') }
$('#cartoons').onclick = () => { location.hash = conceptHash('cartoons') }
$('#latest').onclick = () => { location.hash = conceptHash('new') }
$('#saved').onclick = () => { location.hash = conceptHash('saved') }
$('#everything').onclick = $('#empty button').onclick = () => { location.hash = conceptHash('all') }
favourite.onclick = ()=>togglePick(current)
phone.onclick = ()=>{
  const narrow = stage.classList.toggle('narrow')
  pressed(phone,narrow)
  phone.innerHTML = narrow ? icon('monitor')+'<span>Desktop</span>' : icon('phone')+'<span>Phone</span>'
  window.scrollTo(0,0)
}
// Keep the style in the URL so a shared link opens the same design.
const styleControls = document.querySelectorAll('.brand-toggle')
const journalColours = $('#journal-colours')
const dashColours = $('#dash-colours')
const swatches = [...dashColours.querySelectorAll('button')]
const viewerStyle = $('.toolbar .brand-toggle')
function conceptHash(id) {
  if (document.body.classList.contains('branded')) return '#'+id+'/brand'
  const palette = id === concepts[current]?.id && stage.dataset.palette
  return '#'+id+(palette ? '/'+palette : '')
}
function setStyle(style) {
  const branded = style === 'brand'
  const id = concepts[current]?.id
  const journal = id === 'journal'
  dashColours.hidden = id !== 'dash'
  journalColours.hidden = !journal
  viewerStyle.hidden = journal
  journalColours.value = style || ''
  if (journalColours.selectedIndex < 0) journalColours.value = ''
  delete stage.dataset.palette
  if (journal && !branded && journalColours.value) stage.dataset.palette = journalColours.value
  if (id === 'dash') {
    const selected = swatches.find(b => b.dataset.palette === style) || swatches[0]
    if (!branded) stage.dataset.palette = selected.dataset.palette
    for (const swatch of swatches) pressed(swatch, !branded && swatch === selected)
  }
  document.body.classList.toggle('branded', branded)
  styleControls.forEach(button => pressed(button, branded))
  cards.forEach((card, i) => {
    const hash = conceptHash(concepts[i].id)
    card.querySelector('.snapshot > a').hash = hash
    card.querySelector('.caption a').hash = hash
  })
}
function chooseStyle(style) {
  setStyle(style)
  history.replaceState(null, '', conceptHash(concepts[current]?.id || filter))
}
journalColours.onchange = () => chooseStyle(journalColours.value)
for (const swatch of swatches) swatch.onclick = () => chooseStyle(swatch.dataset.palette)
for (const control of styleControls) {
  control.onclick = () => chooseStyle(document.body.classList.contains('branded') ? '' : 'brand')
}

function step(by) {
  const choices = concepts.filter(visible)
  if (choices.length < 2) return $('#back').click()
  const i = choices.indexOf(concepts[current])
  const next = i < 0 ? (by > 0 ? 0 : choices.length - 1) : (i+by+choices.length)%choices.length
  location.hash = conceptHash(choices[next].id)
}
$('#back').onclick = ()=>{location.hash = conceptHash(filter)}
$('#prev').onclick = ()=>step(-1)
$('#next').onclick = ()=>step(1)
window.addEventListener('keydown',event=>{
  if (current < 0 || event.altKey || event.metaKey || event.ctrlKey) return
  if (event.key === 'Escape') $('#back').click()
  if (event.target.matches('select, input')) return
  if (event.key === 'ArrowRight') step(1)
  if (event.key === 'ArrowLeft') step(-1)
})

let disconnectConcept
function route() {
  disconnectConcept?.()
  disconnectConcept = undefined
  const previous = current
  const [id, style] = location.hash.slice(1).split('/')
  current = concepts.findIndex(c=>c.id === id)
  if (current < 0) filter = id === 'saved' || collections.has(id) ? id : 'all'
  else if (!visible(concepts[current])) filter = collectionFor(id)
  setStyle(style)
  if (previous < 0) savedY = current < 0 ? 0 : scrollY
  overview.hidden = current >= 0
  reader.hidden = current < 0
  updatePicks()
  if (current < 0) {
    document.title = 'EspDesktop · '+$('.intro h1').textContent
    stage.replaceChildren()
    if (previous >= 0) cards[previous].querySelector('.caption a').focus({preventScroll:true})
    window.scrollTo(0,savedY)
    return
  }
  const c = concepts[current]
  document.title = c.name+' · EspDesktop'
  $('#current').innerHTML = `<b>${num(current+1)} / ${concepts.length}</b>${c.name}`
  stage.innerHTML = render(c,false)
  wirePage(c.id)
  disconnectConcept = c.connect?.(stage.querySelector('article'))
  if (previous < 0) $('#back').focus({preventScroll:true})
  window.scrollTo(0,0)
}
history.scrollRestoration = 'manual'
window.addEventListener('hashchange',route)
route()

function wirePage(id) {
  const find = s => stage.querySelector(s)
  const all = s => [...stage.querySelectorAll(s)]
  function show(selector) {
    const section = find(selector)
    section.scrollIntoView({block:'start'})
    section.focus({preventScroll:true})
  }
  function launch(app) {
    all('.launcher .tiles button').forEach(b => pressed(b, b.dataset.action === 'launch-'+app))
    find('.feedback').innerHTML = `${appIcon(app)} Open ${app}`
  }
  function orbit(app) {
    all('.switcher button').forEach(b=>pressed(b,b.getAttribute('aria-label')===app))
    find('.app-story').innerHTML = `<h2>${app}</h2><p>${uses[app]}</p>`
  }
  let selected = 4
  function select(i) {
    selected = i
    all('.canvas .tiles button').forEach((b,j)=>pressed(b,j===i))
  }
  function chooseKey(i) {
    all('.shortcut-pad button').forEach((b,j)=>pressed(b,j===i))
    find('.example').innerHTML = keyExample(i)
  }
  function chooseImage(i) {
    find('figure').innerHTML = photo(layouts[i][0])
    all('.choices button').forEach((b,j)=>pressed(b,j===i))
    find('.choices p').textContent = layouts[i][2]
  }
  if (id==='orbit') orbit('Slack')
  if (id==='lab') select(4)
  if (id==='club') chooseKey(1)
  if (id==='index') chooseImage(0)
  stage.onclick = event=>{
    const target = event.target.closest('[data-action]')
    if (!target) return
    const action = target.dataset.action
    const [type,arg] = action.split('-')
    if (['setup','story','launcher','questions'].includes(action)) {
      show('.'+action)
    }
    if (action==='welcome' || action==='top') {
      window.scrollTo(0,0)
      find('.classic-window')?.animate([{transform:'scale(.96)'},{transform:'scale(1)'}],160)
    }
    if (action.endsWith('-photo')) {
      const figure = find('figure')
      const next = (+figure.dataset.index+(type==='previous'?2:1))%3
      figure.dataset.index = next
      figure.innerHTML = galleryFrame(next)
      find('[data-action="'+action+'"]').focus({preventScroll:true})
    }
    if (type==='orbit') { orbit(arg); show('.story') }
    if (type==='key') chooseKey(+arg)
    if (type==='view') chooseImage(+arg)
    if (type==='launch') launch(arg)
    if (type==='select') select(+arg)
    if (type==='paint') all('.canvas .tiles button')[selected].style.background = editorColours[+arg]
    if (type==='app') {
      const b = all('.canvas .tiles button')[selected]
      b.innerHTML = appIcon(arg)
      b.setAttribute('aria-label',arg)
    }
    if (type==='reset') {
      all('.canvas .tiles button').forEach((b,i)=>{
        b.style.background = ''
        b.innerHTML = appIcon(apps[i])
        b.setAttribute('aria-label',apps[i])
      })
      select(4)
    }
  }
}
