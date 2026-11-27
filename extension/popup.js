const $ = (selector) => document.querySelector(selector)
const loginView = $('#loginView')
const recorderView = $('#recorderView')
const feedback = $('#feedback')
const loginForm = $('#loginForm')
const loginButton = $('#loginButton')
const recordButton = $('#recordButton')
const recordingStatus = $('#recordingStatus')
const openAppButton = $('#openAppButton')
let currentTab = null
let currentState = null
let clockTimer = null

function apiUrl(base, route) { return `${base.replace(/\/$/, '')}${route}` }

function message(text, isError = true) {
  feedback.textContent = text
  feedback.hidden = !text
  feedback.style.background = isError ? '#fff0f3' : '#f1faf4'
  feedback.style.color = isError ? '#8c3331' : '#36724e'
}

async function loadTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  currentTab = tab || null
  const state = await chrome.runtime.sendMessage({
    type: 'GET_STATE',
    tabUrl: currentTab?.url || '',
    tabId: currentTab?.id
  })
  currentState = state
  $('#apiBase').value = state.apiBase || 'http://localhost:8081/api'
  return state
}

function render(state) {
  currentState = state
  $('#connectionDot').style.background = state.signedIn ? '#6baa7c' : '#d6a3d0'
  if (!state.signedIn) {
    loginView.hidden = false
    recorderView.hidden = true
    return
  }
  loginView.hidden = true
  recorderView.hidden = false
  $('#userEmail').textContent = state.userEmail || ''
  const session = state.recordingSession || { status: 'idle' }
  const supported = Boolean(state.supportedTab)
  const activeForTab = Boolean(state.isCurrentTabRecording)
  $('#meetingContext').textContent = supported
    ? `Ready on ${currentTab?.title || 'this meeting tab'}. MeetMind will capture this tab’s audio and your microphone.`
    : 'Open a Google Meet or Zoom meeting in this tab to record it.'

  recordingStatus.className = 'recording-status'
  openAppButton.hidden = true
  if (session.status === 'recording') {
    recordingStatus.classList.add('is-recording')
    const elapsed = Math.max(0, Math.floor((Date.now() - session.startedAt) / 1000))
    recordingStatus.textContent = activeForTab
      ? `Recording · ${formatClock(elapsed)}. Tab audio and microphone are being captured.`
      : 'MeetMind is recording a different meeting tab.'
    recordButton.textContent = activeForTab ? 'Stop and save recording' : 'Recording in another tab'
    recordButton.classList.toggle('stop-button', activeForTab)
    recordButton.disabled = !activeForTab
  } else if (session.status === 'uploading' || session.status === 'processing') {
    recordingStatus.textContent = session.message || (session.status === 'uploading' ? 'Saving the recording…' : 'Starting transcription…')
    recordButton.textContent = session.status === 'uploading' ? 'Saving…' : 'Processing…'
    recordButton.classList.remove('stop-button')
    recordButton.disabled = true
  } else if (session.status === 'done') {
    recordingStatus.textContent = session.message || 'Recording saved and processing started.'
    recordButton.textContent = supported ? 'Record another meeting' : 'Open a meeting tab'
    recordButton.disabled = !supported
    openAppButton.hidden = false
  } else if (session.status === 'error') {
    recordingStatus.classList.add('is-error')
    recordingStatus.textContent = session.message || 'Recording failed.'
    recordButton.textContent = supported ? 'Try recording again' : 'Open a meeting tab'
    recordButton.disabled = !supported
    openAppButton.hidden = !session.meetingId
  } else {
    recordingStatus.textContent = ''
    recordButton.textContent = supported ? 'Start recording' : 'Open a meeting tab'
    recordButton.disabled = !supported
    recordButton.classList.remove('stop-button')
  }
  if (session.status === 'recording' && activeForTab) {
    clearInterval(clockTimer)
    clockTimer = setInterval(() => {
      const elapsedNow = Math.max(0, Math.floor((Date.now() - session.startedAt) / 1000))
      recordingStatus.textContent = `Recording · ${formatClock(elapsedNow)}. Tab audio and microphone are being captured.`
    }, 1000)
  } else clearInterval(clockTimer)
}

async function refreshState() {
  try {
    const fresh = await loadTab()
    if (fresh.signedIn) {
      const { authToken } = await chrome.storage.local.get('authToken')
      const response = await fetch(apiUrl(fresh.apiBase, '/auth/me'), {
        headers: { Authorization: `Bearer ${authToken}` }
      })
      if (!response.ok) {
        await chrome.storage.local.remove(['authToken', 'userEmail'])
        render({ ...fresh, signedIn: false })
        return
      }
    }
    render(fresh)
  } catch (error) {
    render({ signedIn: false, apiBase: 'http://localhost:8081/api', recordingSession: { status: 'idle' } })
    message(error.message || 'Could not connect to MeetMind.')
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  loginButton.disabled = true
  loginButton.textContent = 'Signing in…'
  message('')
  const apiBase = $('#apiBase').value.trim().replace(/\/$/, '')
  try {
    const response = await fetch(apiUrl(apiBase, '/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: $('#email').value.trim(), password: $('#password').value })
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.message || result.error || `Sign in failed (${response.status})`)
    await chrome.storage.local.set({ apiBase, authToken: result.token, userEmail: result.user.email })
    $('#password').value = ''
    message('Signed in to MeetMind.', false)
    await refreshState()
  } catch (error) {
    message(error.message || 'Could not sign in. Check that MeetMind is running.')
  } finally {
    loginButton.disabled = false
    loginButton.textContent = 'Sign in'
  }
})

recordButton.addEventListener('click', async () => {
  const session = currentState?.recordingSession || { status: 'idle' }
  const isStopping = session.status === 'recording' && currentState?.isCurrentTabRecording
  recordButton.disabled = true
  recordButton.textContent = isStopping ? 'Saving…' : 'Starting…'
  message('')
  try {
    const result = await chrome.runtime.sendMessage({
      type: isStopping ? 'STOP_RECORDING' : 'START_RECORDING',
      tabId: currentTab?.id
    })
    if (!result?.ok) throw new Error(result?.error || 'MeetMind could not start recording.')
    await refreshState()
  } catch (error) {
    message(error.message || 'Could not record this meeting.')
    await refreshState()
  }
})

$('#signoutButton').addEventListener('click', async () => {
  await chrome.storage.local.remove(['authToken', 'userEmail'])
  message('Signed out.')
  await refreshState()
})

openAppButton.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'OPEN_MEETMIND' }))
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.recordingSession) void refreshState()
})
function formatClock(seconds) { return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}` }
void refreshState()
