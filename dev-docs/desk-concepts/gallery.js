const $ = s => document.querySelector(s)
const stage = $('#stage')
const overview = $('#overview')
const viewer = $('#reader')
const lightbox = $('#lightbox')
let current
let filtered = false
let galleryY = 0
const favourites = new Set()
const key = 'espdesktop-real-desks'
const press = (el,on)=>el.setAttribute('aria-pressed',String(on))
try {
  const saved = JSON.parse(localStorage.getItem(key) || '[]')
  for (const d of desks) if (saved.includes(d.id)) favourites.add(d.id)
} catch { /* Local previews may not have access to storage. */ }

$('#back').innerHTML = icon('grid')+'<span>Collection</span>'
$('#like').innerHTML = icon('heart')
$('#view').innerHTML = icon('photo')+'<span>Desk photo</span>'
$('#phone').innerHTML = icon('phone')+'<span>Phone</span>'
$('#prev').innerHTML = icon('left')
$('#next').innerHTML = icon('right')

// Scale the actual desktop composition so small previews never switch to the phone layout.
const resizer = new ResizeObserver(entries=>{
  for (const {target,contentRect} of entries) {
    target.firstElementChild.style.transform = `scale(${contentRect.width/1360})`
  }
})
const cards = desks.map(d=>{
  const el = document.createElement('section')
  el.innerHTML = `<div class="preview">
    <div class="page" inert aria-hidden="true">${render(d,true)}</div>
    <a href="#${d.id}" tabindex="-1" aria-hidden="true"></a>
    </div>
    <div class="caption">
      <a href="#${d.id}"><small>${d.id}</small>${d.name}</a>
      <button aria-label="Favourite ${d.name}">${icon('heart')}</button>
    </div>
    <p>${d.summary}</p>`
  el.querySelector('.caption button').onclick = ()=>toggle(d)
  $('#grid').append(el)
  resizer.observe(el.firstElementChild)
  return el
})
function refresh() {
  cards.forEach((card,i)=>{
    const saved = favourites.has(desks[i].id)
    card.hidden = filtered && !saved
    press(card.querySelector('.caption button'),saved)
  })
  press($('#all'),!filtered)
  press($('#saved'),filtered)
  $('#empty').hidden = !filtered || favourites.size>0
  $('#saved span').textContent = favourites.size
  if (current) press($('#like'),favourites.has(current.id))
}
function toggle(d) {
  if (favourites.has(d.id)) favourites.delete(d.id)
  else favourites.add(d.id)
  refresh()
  try { localStorage.setItem(key,JSON.stringify([...favourites])) } catch {}
}
function route() {
  const last = current
  current = desks.find(d=>location.hash==='#'+d.id)
  if (!last) galleryY = scrollY
  if (lightbox.open) lightbox.close()
  overview.hidden = !!current
  viewer.hidden = !current
  refresh()
  if (!current) {
    document.title = 'EspDesktop — Real desks'
    stage.replaceChildren()
    if (last) cards[desks.indexOf(last)].querySelector('.caption a').focus({preventScroll:true})
    scrollTo(0,galleryY)
    return
  }
  document.title = current.name+' — EspDesktop'
  $('#current').innerHTML = `<small>${current.id}</small>${current.name}`
  stage.innerHTML = render(current)
  if (!last) $('#back').focus({preventScroll:true})
  scrollTo(0,0)
}
function change(by) {
  const i = desks.indexOf(current)
  for (let offset=1;offset<=desks.length;offset++) {
    const d = desks[(i+by*offset+desks.length)%desks.length]
    if (!filtered || favourites.size<2 || favourites.has(d.id)) {
      location.hash = d.id
      return
    }
  }
}
function openPhoto(which) {
  const img = lightbox.querySelector('img')
  const caption = lightbox.querySelector('p')
  if (which==='controller') {
    const [label,,,photo] = figures[current.shot]
    img.src = detailURL(photo)
    img.alt = 'EspDesktop showing '+label.toLowerCase()+' controls'
    caption.textContent = 'EspDesktop · '+label
  } else {
    img.src = photoURL(current.id)
    img.alt = current.alt
    const credit = document.createElement('a')
    credit.textContent = current.photographer+' on Unsplash'
    credit.href = current.source
    credit.target = '_blank'
    credit.rel = 'noopener noreferrer'
    caption.replaceChildren(current.name+' · Photo by ',credit,' · '+current.year)
  }
  lightbox.showModal()
}
$('#all').onclick = $('#empty button').onclick = ()=>{filtered=false;refresh()}
$('#saved').onclick = ()=>{filtered=true;refresh()}
$('#next').onclick = ()=>change(1)
$('#prev').onclick = ()=>change(-1)
$('#like').onclick = ()=>toggle(current)
$('#view').onclick = ()=>openPhoto('photo')
$('#phone').onclick = ()=>{
  const small = stage.classList.toggle('phone')
  press($('#phone'),small)
  $('#phone').innerHTML = icon('phone')+(small?'<span>Desktop</span>':'<span>Phone</span>')
  scrollTo(0,0)
}
lightbox.onclick = event=>{ if (event.target===lightbox) lightbox.close() }
stage.onclick = event=>{
  const b = event.target.closest('button')
  if (!b) return
  const {show,detail} = b.dataset
  if (detail) {
    for (const option of stage.querySelectorAll('[data-detail]')) press(option,option===b)
    stage.querySelector('.detail').innerHTML = detailContent(detail)
  } else if (show==='photo' || show==='controller') openPhoto(show)
  else if (show==='top') { $('#back').focus({preventScroll:true}); scrollTo(0,0) }
  else if (show) {
    const section = stage.querySelector('.'+show)
    section.focus({preventScroll:true})
    section.scrollIntoView({block:'start'})
  }
}
window.addEventListener('keydown',event=>{
  if (!current || lightbox.open || event.altKey || event.ctrlKey || event.metaKey) return
  if (event.key==='Escape') location.hash='all'
  if (event.key==='ArrowRight') change(1)
  if (event.key==='ArrowLeft') change(-1)
})
history.scrollRestoration = 'manual'
window.addEventListener('hashchange',route)
route()
