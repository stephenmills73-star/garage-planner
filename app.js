// Keep money in whole pennies to avoid rounding errors when adding costs.
const categories = ['Building work','Electrics','Plumbing','Insulation','Flooring','Decorating','Fees','Other']
const statuses = ['Planned','Quoted','Paid']
const noteKinds = ['Measurement','Decision','Question for builder','General']
const key = 'garage-planner-v1'
// Older local and cloud plans use these defaults until a stage is changed.
const suggestedStages = [
  ['2027-01-08','Request the builder’s itemised quote'],
  ['2027-01-22','Review inclusions, extras and payment dates'],
  ['2027-02-05','Confirm start date and inspection schedule'],
  ['2027-02-26','Clear the garage and arrange access'],
  ['2027-03-01','Start work and prepare the site'],
  ['2027-03-08','Complete external walls, windows and doors'],
  ['2027-03-15','Complete first fix electrics and plumbing'],
  ['2027-03-22','Check insulation and floor build-up before covering'],
  ['2027-03-29','Plaster walls and ceiling'],
  ['2027-04-12','Finish electrics, plumbing and heating'],
  ['2027-04-19','Decorate and lay flooring'],
  ['2027-04-26','Review snags, final inspection and certificates']
].map(([date,name]) => ({date,name,done:false}))
const stagesOf = plan => plan.stages ?? suggestedStages
function validStage(stage) {
  return stage && typeof stage.name === 'string' && stage.name.trim() && stage.name.length <= 160 &&
    typeof stage.done === 'boolean' && typeof stage.date === 'string' &&
    /^20\d\d-\d\d-\d\d$/.test(stage.date) && Number.isFinite(Date.parse(stage.date)) &&
    new Date(stage.date).toISOString().slice(0,10) === stage.date
}
const byId = id => document.getElementById(id)
const pennies = input => Math.round(input.valueAsNumber * 100)
const money = p => (p / 100).toLocaleString('en-GB', {
  style:'currency', currency:'GBP', minimumFractionDigits:p % 100 ? 2 : 0
})
const amount = n => Number.isSafeInteger(n) && n >= 0 && n <= 9999999900
function valid(data) {
  return data && data.version === 1 && amount(data.limit) && data.limit > 0 &&
    (data.notes === undefined || (Array.isArray(data.notes) && data.notes.every(n =>
      n && noteKinds.includes(n.kind) && typeof n.text === 'string' && n.text.trim() && n.text.length <= 5000))) &&
    (data.stages === undefined || (Array.isArray(data.stages) && data.stages.every(validStage))) &&
    amount(data.plan) && (data.reserve === undefined || (amount(data.reserve) && data.reserve <= data.plan)) &&
    Array.isArray(data.items) && data.items.every(item =>
      item && categories.includes(item.category) && statuses.includes(item.status) &&
      typeof item.description === 'string' && item.description.trim() && item.description.length <= 200 &&
      amount(item.planned) && amount(item.actual))
}
function totals(items) {
  return items.reduce((sum,item) => ({
    planned:sum.planned + item.planned, actual:sum.actual + item.actual
  }), {planned:0, actual:0})
}

const initial = {version:1, limit:1800000, plan:1650000, items:[]}
let project = initial
let syncInfo = {owner:null,revision:0,dirty:false}
let stored = null
let onEdit = () => {}
try {
  const saved = stored = localStorage.getItem(key)
  if (saved !== null) {
    const data = JSON.parse(saved)
    if (!valid(data)) throw Error()
    // Older backups and local saves have no sync information.
    const {sync, ...planData} = data
    project = planData
    syncInfo = sync || {...syncInfo,dirty:true}
  }
} catch {
  alert('Cannot read saved data. Saving changes may replace it. Restore a backup if needed.')
}
function save(next, info = null) {
  const metadata = info || {...syncInfo,dirty:true}
  let encoded
  try {
    if (stored !== localStorage.getItem(key)) {
      alert('Another tab changed the plan. Reload before editing.')
      return false
    }
    encoded = JSON.stringify({...next,sync:metadata})
    localStorage.setItem(key,encoded)
    stored = encoded
    syncInfo = metadata
  } catch {

    alert('Could not save. Check browser storage and free space.')
    return false
  }
  project = next
  render()
  if (!info) onEdit()
  return true
}
// Older backups use the original 10% allowance on the works, included in the total.
const reserveOf = data => data.reserve ?? Math.round(data.plan / 11)
function renderBudgetDetails(data) {
  const reserve = reserveOf(data)
  const works = data.plan - reserve
  let outstanding = 0
  let forecast = 0
  for (const item of data.items) {
    if (item.status === 'Quoted') outstanding += Math.max(0,item.planned - item.actual)
    forecast += item.status === 'Paid' ? item.actual : Math.max(item.actual,item.planned)
  }
  const left = Math.max(0,reserve - Math.max(0,forecast - works))
  byId('outstanding').textContent = money(outstanding)
  byId('quoteSummary').textContent = money(outstanding) + ' estimated outstanding on quotes'
  byId('works').textContent = money(works)
  byId('reserve').textContent = money(reserve)
  byId('headroom').textContent = money(data.limit - data.plan)
  byId('reserveLeft').textContent = money(left)
  byId('reserveBar').max = reserve || 1
  byId('reserveBar').value = left
  byId('allocation').textContent = money(forecast) + ' estimated for listed items'
  const warning = byId('forecastWarning')
  warning.hidden = forecast <= data.plan && data.plan <= data.limit
  warning.textContent = Math.max(forecast,data.plan) > data.limit
    ? 'Expected spend exceeds the budget by ' + money(Math.max(forecast,data.plan) - data.limit)
    : 'Listed costs exceed the plan by ' + money(forecast - data.plan)
}
function render() {
  const {limit,plan,items} = project
  const {actual} = totals(items)
  const remaining = limit - actual
  renderCosts(items)
  renderStages()
  renderNotes()
  byId('balance').textContent = remaining < 0 ? 'Over budget' : 'Remaining budget'
  byId('remaining').textContent = money(Math.abs(remaining))
  byId('budget').textContent = money(limit)
  byId('actual').textContent = money(actual)
  byId('planned').textContent = money(plan)
  renderBudgetDetails(project)
  byId('percent').textContent = Number((actual / limit * 100).toFixed(2)) + '% spent'
  byId('bar').max = limit
  byId('bar').value = actual
  byId('warning').hidden = remaining >= 0
  byId('warning').textContent = remaining < 0 ? 'Actual spend exceeds your budget by ' + money(-remaining) : ''
}
byId('edit').onclick = () => {
  byId('limit').value = project.limit / 100
  byId('plan').value = project.plan / 100
  byId('reserveInput').value = reserveOf(project) / 100
  byId('settings').showModal()
}
byId('limits').onsubmit = event => {
  event.preventDefault()
  if (pennies(byId('reserveInput')) > pennies(byId('plan'))) {
    alert('Contingency cannot exceed the costed plan.')
    return
  }
  if (save({...project,reserve:pennies(byId('reserveInput')),limit:pennies(byId('limit')),plan:pennies(byId('plan'))})) byId('settings').close()
}
byId('backup').onclick = () => {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}))
  link.download = 'garage-' + new Date().toISOString().slice(0,10) + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
byId('restore').onclick = () => byId('file').click()
byId('file').onchange = async event => {
  const file = event.target.files[0]
  if (!file) return
  event.target.value = ''
  let data
  try {
    data = JSON.parse(await file.text())
    if (!valid(data)) throw Error()
  } catch {
    alert('Invalid garage planner backup. Nothing changed.')
    return
  }
  if (confirm('Replace this project with the backup containing ' + data.items.length + ' costs? This also replaces your timeline and notes.')) save({version:1,limit:data.limit,plan:data.plan,reserve:data.reserve,items:data.items,stages:data.stages,notes:data.notes})
}
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready)
    .then(() => byId('offline').textContent += ' Ready offline.')
    .catch(() => byId('offline').textContent += ' Offline setup failed.')
}

for (const name of categories) byId('category').append(new Option(name,name))
for (const name of statuses) byId('status').append(new Option(name,name))
let editing = null
function openCost(index) {
  editing = index
  byId('cost').reset()
  byId('title').textContent = index === null ? 'Add cost' : 'Edit cost'
  if (index !== null) {
    const item = project.items[index]
    byId('category').value = item.category
    byId('description').value = item.description
    byId('estimate').value = item.planned / 100
    byId('spent').value = item.actual / 100
    byId('status').value = item.status
  }
  byId('editor').showModal()
}
byId('add').onclick = () => openCost(null)
byId('cost').onsubmit = event => {
  event.preventDefault()
  const item = {
    category:byId('category').value,
    description:byId('description').value.trim(),
    planned:pennies(byId('estimate')),
    actual:pennies(byId('spent')),
    status:byId('status').value
  }
  const items = project.items.slice()
  if (editing === null) items.push(item)
  else items[editing] = item
  if (save({...project,items})) byId('editor').close()
}
function removeCost(index) {
  if (!confirm('Delete “' + project.items[index].description + '”?')) return
  const items = project.items.slice()
  items.splice(index,1)
  save({...project,items})
}

// Use textContent so descriptions from backups are always treated as plain text.
function node(tag,text='',className='') {
  const el = document.createElement(tag)
  el.textContent = text
  el.className = className
  return el
}
function amounts(item) {
  return 'Planned ' + money(item.planned) + ' · Actual ' + money(item.actual)
}
function renderCosts(items) {
  const groups = byId('groups')
  groups.replaceChildren()
  if (!items.length) groups.append(node('p','No costs yet. Add your first estimate or quote to start tracking spend.'))
  for (const category of categories) {
    const costs = items.filter(item => item.category === category)
    if (!costs.length) continue
    const section = node('section')
    const heading = node('div','','row')
    heading.append(node('h3',category),node('small',amounts(totals(costs))))
    section.append(heading)
    for (const item of costs) {
      const index = items.indexOf(item)
      const row = node('article','','row')
      const details = node('div')
      details.append(node('span',item.status),node('strong',item.description),node('small',amounts(item)))
      row.append(details,entryButtons(item.description,() => openCost(index),() => removeCost(index)))
      section.append(row)
    }
    groups.append(section)
  }
}
// One reusable action sheet keeps the labels readable on narrow screens.
function entryButtons(title,edit,remove) {
  const trigger = node('button','⋮','more')
  trigger.setAttribute('aria-label','Options for ' + title)
  trigger.setAttribute('aria-haspopup','dialog')
  trigger.onclick = () => {
    const dialog = byId('actions')
    byId('actionTitle').textContent = title
    byId('changeEntry').onclick = () => { dialog.close(); edit() }
    byId('deleteEntry').onclick = () => { dialog.close(); remove() }
    dialog.showModal()
  }
  return trigger
}
function updateStages(stages) {
  stages.sort((a,b) => a.date.localeCompare(b.date))
  return save({...project,stages})
}
function openStage(index) {
  const stages = stagesOf(project)
  const stage = stages[index]
  byId('stageTitle').textContent = stage ? 'Edit stage' : 'Add stage'
  byId('stageName').value = stage?.name || ''
  byId('target').value = stage?.date || ''
  byId('stageForm').onsubmit = event => {
    event.preventDefault()
    const next = stages.slice()
    next[index] = {name:byId('stageName').value.trim(),date:byId('target').value,done:stage?.done || false}
    if (validStage(next[index]) && updateStages(next)) byId('stageDialog').close()
  }
  byId('stageDialog').showModal()
}
byId('addStage').onclick = () => openStage(stagesOf(project).length)

function formatTarget(date) {
  return new Date(date).toLocaleDateString('en-GB',{dateStyle:'medium',timeZone:'UTC'})
}
// Compare calendar dates so daylight saving and the time of day don't shift deadlines.
function todayNumber(now = new Date()) {
  return Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()) / 86400000
}
function stageStatus(stage,today) {
  const days = Date.parse(stage.date) / 86400000 - today
  if (stage.done) return ['Complete','done']
  if (days < 0) return ['Overdue','late']
  if (days === 0) return ['Due today','soon']
  if (days <= 7) return ['Due soon','soon']
  return ['Upcoming','upcoming']
}
let renderedDay
function renderStages() {
  renderedDay = todayNumber()
  const stages = stagesOf(project)
  const list = byId('stages')
  list.replaceChildren()
  const done = stages.filter(stage => stage.done).length
  byId('progressText').textContent = done + ' of ' + stages.length + ' stages complete'
  const upcoming = stages.find(stage => !stage.done)
  byId('stagePercent').textContent = done + '/' + stages.length + ' · ' + Math.round(100 * done / (stages.length || 1)) + '%'
  byId('stageBar').max = stages.length || 1
  byId('stageBar').value = done
  byId('nextDate').textContent = upcoming ? formatTarget(upcoming.date) : 'Timeline'
  byId('nextStep').textContent = upcoming?.name ||
    (stages.length ? 'All stages complete' : 'Add a stage to your timeline')
  stages.forEach((stage,index) => {
    const row = node('div','','row entry')
    const label = node('label')
    const tick = node('input')
    tick.type = 'checkbox'
    tick.checked = stage.done
    tick.onchange = () => {
      const next = stages.slice()
      next[index] = {...stage,done:tick.checked}
      if (!updateStages(next)) tick.checked = stage.done
      else list.querySelectorAll('input')[index].focus({preventScroll:true})
    }
    const text = node('span')
    const date = node('small',formatTarget(stage.date))
    const [status,style] = stageStatus(stage,renderedDay)
    date.append(node('span',status,'tag ' + style))
    text.append(node('strong',stage.name),date)
    label.append(tick,text)
    row.append(label,entryButtons(stage.name,() => openStage(index),() => {
      if (confirm('Delete “' + stage.name + '”?')) updateStages(stages.filter((_,i) => i !== index))
    }))
    list.append(row)
  })
}
for (const kind of noteKinds) {
  byId('noteKind').append(new Option(kind,kind))
  byId('filterNotes').append(new Option(kind,kind))
}
byId('filterNotes').onchange = renderNotes
byId('addNote').onclick = () => openNote()
byId('noteText').oninput = () => byId('noteText').setCustomValidity('')

function openNote(index) {
  const notes = project.notes || []
  const old = notes[index]
  byId('noteTitle').textContent = old ? 'Edit note' : 'Add note'
  byId('noteKind').value = old?.kind || byId('filterNotes').value || 'General'
  byId('noteText').value = old?.text || ''
  byId('noteText').setCustomValidity('')
  byId('noteForm').onsubmit = event => {
    event.preventDefault()
    const note = {kind:byId('noteKind').value,text:byId('noteText').value.trim()}
    if (!note.text) {
      byId('noteText').setCustomValidity('Enter a note before saving.')
      byId('noteText').reportValidity()
      return
    }
    const next = notes.slice()
    if (old) next[index] = note
    else next.unshift(note)
    if (byId('filterNotes').value) byId('filterNotes').value = note.kind
    if (save({...project,notes:next})) byId('noteDialog').close()
  }
  byId('noteDialog').showModal()
}
function renderNotes() {
  const notes = project.notes || []
  const list = byId('notes')
  list.replaceChildren()
  const filter = byId('filterNotes').value
  notes.forEach((note,index) => {
    if (filter && note.kind !== filter) return
    const card = node('div','','entry')
    const heading = node('div','','row')
    heading.append(node('strong',note.kind),entryButtons(note.kind,() => openNote(index),() => {
      if (confirm('Delete this note?')) save({...project,notes:notes.filter((_,i) => i !== index)})
    }))
    card.append(heading,node('p',note.text))
    list.append(card)
  })
  if (!list.children.length) list.append(node('p',filter ? 'No notes of this type yet.' :
    'Keep measurements, decisions and questions for your builder here.'))
}
render()

// Hash routes work on GitHub Pages and offline without requesting new pages.
const screens = {home:'home',costs:'costs',timeline:'timeline',notes:'notebook',settings:'preferences'}
function showScreen() {
  const route = location.hash.slice(2)
  const current = Object.hasOwn(screens,route) ? route : 'home'
  for (const [name,id] of Object.entries(screens)) {
    byId(id).hidden = name !== current
    if (name === 'settings') continue
    const tab = byId('tab-' + name)
    if (name === current) tab.setAttribute('aria-current','page')
    else tab.removeAttribute('aria-current')
  }
  document.title = 'Garage planner · ' + current[0].toUpperCase() + current.slice(1)
  window.scrollTo(0,0)
}
window.addEventListener('hashchange',showScreen)
showScreen()

function refreshDates() {
  if (renderedDay !== todayNumber()) renderStages()
}
window.addEventListener('focus',refreshDates)
setInterval(refreshDates,60000)
