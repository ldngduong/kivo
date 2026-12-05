const $ = (id) => document.getElementById(id)

function setStatus(message, isError = false) {
  const el = $('status')
  el.textContent = message
  el.className = isError ? 'err' : 'ok'
}

async function loadConfig() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['kivoApiUrl', 'kivoPat'], (res) => {
      resolve({
        apiUrl: (res.kivoApiUrl || '').replace(/\/+$/, ''),
        pat: res.kivoPat || '',
      })
    })
  })
}

async function init() {
  const config = await loadConfig()
  $('apiUrl').value = config.apiUrl
  $('pat').value = config.pat

  if (!config.apiUrl || !config.pat) {
    $('configPanel').classList.remove('hidden')
    $('clipPanel').classList.add('hidden')
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab) {
    $('title').value = tab.title || ''
    $('url').value = tab.url || ''
  }
}

$('toggleConfig').addEventListener('click', () => {
  $('configPanel').classList.toggle('hidden')
  $('clipPanel').classList.toggle('hidden')
  setStatus('')
})

$('saveConfig').addEventListener('click', () => {
  const kivoApiUrl = $('apiUrl').value.trim().replace(/\/+$/, '')
  const kivoPat = $('pat').value.trim()
  if (!kivoApiUrl || !kivoPat) {
    setStatus('Please enter both Kivo API URL and Personal Access Token.', true)
    return
  }
  chrome.storage.local.set({ kivoApiUrl, kivoPat }, () => {
    $('configPanel').classList.add('hidden')
    $('clipPanel').classList.remove('hidden')
    setStatus('Settings saved.')
  })
})

async function postToKivo(path, payload) {
  const { apiUrl, pat } = await loadConfig()
  if (!apiUrl || !pat) {
    setStatus('Configure Kivo API URL & Token in Settings first.', true)
    return null
  }
  const base = apiUrl.endsWith('/api/v1') ? apiUrl : `${apiUrl}/api/v1`
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${pat}`,
    },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.message || `HTTP ${res.status}`)
  }
  return data
}

$('clipBookmark').addEventListener('click', async () => {
  setStatus('Saving bookmark...')
  try {
    const tags = $('tags')
      .value.split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const res = await postToKivo('/capture/bookmark', {
      url: $('url').value.trim(),
      title: $('title').value.trim() || undefined,
      description: $('note').value.trim() || undefined,
      tags: tags.length ? tags : undefined,
    })
    if (res) {
      setStatus(res.deduplicated ? 'Updated existing bookmark in Kivo!' : 'Saved bookmark to Kivo!')
    }
  } catch (err) {
    setStatus(err.message || 'Failed to save bookmark.', true)
  }
})

$('clipInbox').addEventListener('click', async () => {
  setStatus('Sending to inbox...')
  try {
    const title = $('title').value.trim()
    const url = $('url').value.trim()
    const note = $('note').value.trim()
    const content = [title, note, url].filter(Boolean).join('\n')
    const res = await postToKivo('/inbox', {
      content,
      url: url || undefined,
      source: 'CLIPPER',
    })
    if (res) {
      setStatus('Captured into Kivo Inbox!')
    }
  } catch (err) {
    setStatus(err.message || 'Failed to capture into inbox.', true)
  }
})

void init()
