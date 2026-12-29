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
    amount(data.plan) && Array.isArray(data.items) && data.items.every(item =>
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
function render() {
  const {limit,plan,items} = project
  const {actual,planned} = totals(items)
  const remaining = limit - actual
  renderCosts(items)
  renderStages()
  renderNotes()
  byId('balance').textContent = remaining < 0 ? 'Over budget' : 'Remaining budget'
  byId('remaining').textContent = money(Math.abs(remaining))
  byId('budget').textContent = money(limit)
  byId('actual').textContent = money(actual)
  byId('planned').textContent = money(Math.max(plan,planned))
  byId('allocation').textContent = planned > plan
    ? money(planned-plan) + ' above the costed plan'
    : money(plan-planned) + ' still to allocate, including any reserve'
  byId('percent').textContent = Number((actual / limit * 100).toFixed(2)) + '% spent'
  byId('bar').max = limit
  byId('bar').value = actual
  byId('warning').hidden = remaining >= 0
  byId('warning').textContent = remaining < 0 ? 'Actual spend exceeds your budget by ' + money(-remaining) : ''
}
byId('edit').onclick = () => {
  byId('limit').value = project.limit / 100
  byId('plan').value = project.plan / 100
  byId('settings').showModal()
}
byId('limits').onsubmit = event => {
  event.preventDefault()
  if (save({...project,limit:pennies(byId('limit')),plan:pennies(byId('plan'))})) byId('settings').close()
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
  if (confirm('Replace this project with the backup containing ' + data.items.length + ' costs? This also replaces your timeline and notes.')) save({version:1,limit:data.limit,plan:data.plan,items:data.items,stages:data.stages,notes:data.notes})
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
      const controls = node('div')
      const edit = node('button','Edit')
      const remove = node('button','Delete')
      edit.onclick = () => openCost(index)
      remove.onclick = () => removeCost(index)
      controls.append(edit,remove)
      row.append(details,controls)
      section.append(row)
    }
    groups.append(section)
  }
}
function entryButtons(edit,remove) {
  const controls = node('div')
  const change = node('button','Edit')
  const del = node('button','Delete')
  change.onclick = edit
  del.onclick = remove
  controls.append(change,del)
  return controls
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

function renderStages() {
  const stages = stagesOf(project)
  const list = byId('stages')
  list.replaceChildren()
  const done = stages.filter(stage => stage.done).length
  byId('progressText').textContent = done + ' of ' + stages.length + ' stages complete'
  byId('nextStep').textContent = stages.find(stage => !stage.done)?.name ||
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
    const date = new Date(stage.date).toLocaleDateString('en-GB',{dateStyle:'medium',timeZone:'UTC'})
    text.append(node('strong',stage.name),node('small',date))
    label.append(tick,text)
    row.append(label,entryButtons(() => openStage(index),() => {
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
    heading.append(node('strong',note.kind),entryButtons(() => openNote(index),() => {
      if (confirm('Delete this note?')) save({...project,notes:notes.filter((_,i) => i !== index)})
    }))
    card.append(heading,node('p',note.text))
    list.append(card)
  })
  if (!list.children.length) list.append(node('p',filter ? 'No notes of this type yet.' :
    'Keep measurements, decisions and questions for your builder here.'))
}
render()
