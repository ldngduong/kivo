const $ = (id) => document.getElementById(id)

let isBusy = false

function setStatus(message, isError = false) {
  const el = $('status')
  el.textContent = message
  el.className = isError ? 'err' : 'ok'
}

function setBusy(busy) {
  isBusy = busy
  $('clipBookmark').disabled = busy
  $('clipInbox').disabled = busy
}

function isValidApiBaseUrl(raw) {
  try {
    const parsed = new URL(raw)
    if (parsed.protocol === 'https:') return true
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true
    }
    return false
  } catch {
    return false
  }
}

function parseHttpUrl(raw) {
  if (!raw) return null
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed.toString()
  } catch {
    return null
  }
}

async function loadConfig() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['kivoApiUrl', 'kivoPat'], (res) => {
      if (chrome.runtime?.lastError) {
        resolve({ apiUrl: '', pat: '' })
        return
      }
      resolve({
        apiUrl: (res.kivoApiUrl || '').replace(/\/+$/, ''),
        pat: res.kivoPat || '',
      })
    })
  })
}

async function init() {
  try {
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
      const httpUrl = parseHttpUrl(tab.url || '')
      $('url').value = httpUrl || ''
    }
  } catch (err) {
    setStatus(err?.message || 'Could not initialize Kivo Clipper.', true)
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
  if (!isValidApiBaseUrl(kivoApiUrl)) {
    setStatus('API URL must use https:// (or http://localhost for local dev).', true)
    return
  }
  chrome.storage.local.set({ kivoApiUrl, kivoPat }, () => {
    if (chrome.runtime?.lastError) {
      setStatus('Could not save settings.', true)
      return
    }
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
  if (!isValidApiBaseUrl(apiUrl)) {
    throw new Error('Invalid Kivo API URL. Use https:// (or http://localhost).')
  }
  const base = apiUrl.endsWith('/api/v1') ? apiUrl : `${apiUrl}/api/v1`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15_000)
  try {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      credentials: 'omit',
      signal: controller.signal,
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
  } finally {
    clearTimeout(timer)
  }
}

$('clipBookmark').addEventListener('click', async () => {
  if (isBusy) return
  const validUrl = parseHttpUrl($('url').value.trim())
  if (!validUrl) {
    setStatus('Please enter a valid http(s) URL to save as a bookmark.', true)
    return
  }
  setBusy(true)
  setStatus('Saving bookmark...')
  try {
    const tags = $('tags')
      .value.split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const res = await postToKivo('/capture/bookmark', {
      url: validUrl,
      title: $('title').value.trim() || undefined,
      description: $('note').value.trim() || undefined,
      tags: tags.length ? tags : undefined,
    })
    if (res) {
      setStatus(res.deduplicated ? 'Updated existing bookmark in Kivo!' : 'Saved bookmark to Kivo!')
    }
  } catch (err) {
    setStatus(err?.name === 'AbortError' ? 'Request timed out.' : err?.message || 'Failed to save bookmark.', true)
  } finally {
    setBusy(false)
  }
})

$('clipInbox').addEventListener('click', async () => {
  if (isBusy) return
  const title = $('title').value.trim()
  const rawUrl = $('url').value.trim()
  const validUrl = parseHttpUrl(rawUrl)
  const note = $('note').value.trim()
  const content = [title, note, validUrl || rawUrl].filter(Boolean).join('\n')
  if (!content) {
    setStatus('Please enter a title, note, or URL to capture.', true)
    return
  }
  setBusy(true)
  setStatus('Sending to inbox...')
  try {
    const res = await postToKivo('/inbox', {
      content,
      url: validUrl || undefined,
      source: 'CLIPPER',
    })
    if (res) {
      setStatus('Captured into Kivo Inbox!')
    }
  } catch (err) {
    setStatus(err?.name === 'AbortError' ? 'Request timed out.' : err?.message || 'Failed to capture into inbox.', true)
  } finally {
    setBusy(false)
  }
})

void init()
