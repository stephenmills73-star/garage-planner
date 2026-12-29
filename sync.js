// Only public project settings belong here. Never use a secret or service role key.
const projectUrl = 'https://nljvoqokfbjwwoxirnus.supabase.co'
const publishableKey = 'sb_publishable_lzpxi8O055dRGNSsu9-Glw_TjTg4_rw'

function statusLine(message) {
  byId('state').textContent = message
  const badge = byId('badge')
  badge.textContent = message.startsWith('Synced') ? '✓ Synced' :
    message.startsWith('Offline') ? 'Offline' :
    message.startsWith('Local only') ? 'Sign in' :
    message.startsWith('Connecting') ? 'Connecting…' :
    message.includes('waiting') || message.includes('Waiting') ? 'Pending' :
    message.startsWith('Both copies') ? 'Conflict' : 'Check sync'
}
let client
let busy = false
let conflictRevision = null
const editingForm = () => byId('actions').open || byId('editor').open || byId('settings').open || byId('stageDialog').open || byId('noteDialog').open

function decide(local, remote, choice) {
  if (!remote) return local.revision ? 'missing' : 'insert'
  if (choice === 'pull') return 'pull'
  if (choice === 'push') return 'update'
  if (local.revision !== remote.revision) return local.dirty ? 'conflict' : 'pull'
  return local.dirty ? 'update' : 'current'
}

async function sync(choice = '') {
  if (busy || editingForm() || !navigator.onLine) return
  busy = true
  byId('logout').disabled = true
  try {
    const {data,error} = await client.auth.getSession()
    if (error) throw error
    const user = data.session?.user
    byId('login').hidden = !!user
    byId('logout').hidden = !user
    if (!user) {
      byId('conflict').hidden = true
      return statusLine('Local only · Sign in to sync this plan.')
    }
    if (syncInfo.owner && syncInfo.owner !== user.id) {
      byId('conflict').hidden = true
      return statusLine('This plan belongs to a different account. Sign out and use the original Google account.')
    }
    const table = () => client.from('garage_plans')
    const result = await table().select('revision,data').eq('owner',user.id).maybeSingle()
    if (result.error) throw result.error
    const remote = result.data
    if (remote && !valid(remote.data)) throw Error('Invalid cloud plan')
    if (editingForm()) return
    if (choice && conflictRevision !== remote?.revision) choice = ''
    const action = decide(syncInfo,remote,choice)
    byId('conflict').hidden = action !== 'conflict'
    if (action === 'conflict') {
      conflictRevision = remote.revision
      const summary = p => p.items.length + ' costs, ' + money(totals(p.items).actual) + ' spent, ' + money(p.limit) + ' budget, ' + stagesOf(p).filter(s => s.done).length + ' stages done, ' + (p.notes || []).length + ' notes'
      byId('difference').textContent = 'This device · ' + summary(project) + '. Cloud · ' + summary(remote.data) + '.'
      return statusLine('Both copies have changes. Choose which plan to keep.')
    }
    if (action === 'missing') return statusLine('Cloud copy missing. Sync paused. Export your local backup.')
    let revision = remote?.revision || 0
    let next = project
    let dirty = false
    if (action === 'pull') next = remote.data
    if (action === 'update' || action === 'insert') {
      const snapshot = project
      const row = {data:snapshot,revision:revision+1}
      // Only replace the version we just read. A simultaneous edit makes this fail safely.
      const query = action === 'insert' ? table().insert({...row,owner:user.id})
        : table().update(row).eq('owner',user.id).eq('revision',revision)
      const write = await query.select('revision').single()
      if (write.error) throw write.error
      revision = write.data.revision
      next = project
      dirty = project !== snapshot
    }
    if (action !== 'current' && !save(next,{owner:user.id,revision,dirty})) throw Error('Local save failed')
    statusLine(dirty ? 'New changes waiting to sync.' : 'Synced · ' + user.email + ' · ' + new Date().toLocaleTimeString('en-GB'))
  } catch (error) {
    statusLine('Sync paused. Local data retained. Check your connection and Supabase settings, then retry.')
    console.warn('Sync failed',error.message)
  } finally {
    busy = false
    byId('logout').disabled = false
  }
}

function loadCloud() {
  if (!navigator.onLine) return statusLine('Offline · Changes saved locally.')
  if (client) return sync()
  if (busy) return
  busy = true
  statusLine('Connecting…')
  const sdk = document.createElement('script')
  sdk.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js'
  sdk.onerror = () => {
    busy = false
    statusLine('Sync unavailable. Working locally. Retry when connected.')
  }
  sdk.onload = () => {
    busy = false
    try {
      client = window.supabase.createClient(projectUrl,publishableKey,{auth:{flowType:'pkce'}})
      sync()
    } catch { sdk.onerror() }
  }
  document.head.append(sdk)
}

if (projectUrl && publishableKey) {
  byId('retry').hidden = false
  byId('retry').onclick = loadCloud
  byId('login').onclick = async () => {
    const {error} = await client.auth.signInWithOAuth({
      provider:'google', options:{redirectTo:location.origin + location.pathname}
    })
    if (error) statusLine('Google sign-in failed. Check your redirect URL.')
  }
  byId('logout').onclick = async () => {
    if (busy || !confirm('Sign out? This device keeps the plan available offline.')) return
    const {error} = await client.auth.signOut({scope:'local'})
    if (error) return statusLine('Could not sign out. Check your connection.')
    location.reload()
  }
  for (const choice of ['pull','push']) {
    byId(choice).onclick = () => {
      if (confirm('Keep the ' + (choice === 'pull' ? 'cloud' : 'device') + ' plan and replace the other copy?')) sync(choice)
    }
  }
  onEdit = () => {
    byId('conflict').hidden = true
    statusLine('Saved locally · Waiting to sync.')
    setTimeout(loadCloud,100)
  }
  window.addEventListener('online',loadCloud)
  window.addEventListener('offline',() => statusLine('Offline · Changes saved locally.'))
  window.addEventListener('focus',loadCloud)
  setInterval(() => { if (!document.hidden) loadCloud() },30000)
  loadCloud()
}
