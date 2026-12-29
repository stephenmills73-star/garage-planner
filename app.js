// Keep money in whole pennies to avoid rounding errors when adding costs.
const categories = ['Building work','Electrics','Plumbing','Insulation','Flooring','Decorating','Fees','Other']
const statuses = ['Planned','Quoted','Paid']
const key = 'garage-planner-v1'
const byId = id => document.getElementById(id)
const pennies = input => Math.round(input.valueAsNumber * 100)
const money = p => (p / 100).toLocaleString('en-GB', {
  style:'currency', currency:'GBP', minimumFractionDigits:p % 100 ? 2 : 0
})
const amount = n => Number.isSafeInteger(n) && n >= 0 && n <= 9999999900
function valid(data) {
  return data && data.version === 1 && amount(data.limit) && data.limit > 0 &&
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
  if (confirm('Replace this project with the backup containing ' + data.items.length + ' costs?')) save({version:1,limit:data.limit,plan:data.plan,items:data.items})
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
render()
