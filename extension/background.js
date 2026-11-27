const APP_URL = 'http://localhost:5174/'

function isMeetingUrl(url = '') {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && (
      parsed.hostname === 'meet.google.com' ||
      parsed.hostname === 'zoom.us' ||
      parsed.hostname.endsWith('.zoom.us')
    )
  } catch {
    return false
  }
}

async function getSession() {
  const { recordingSession = { status: 'idle' } } = await chrome.storage.local.get('recordingSession')
  return recordingSession
}

async function getSessionForUi() {
  const recordingSession = await getSession()
  if (!['recording', 'uploading'].includes(recordingSession.status)) return recordingSession

  const offscreenUrl = chrome.runtime.getURL('offscreen.html')
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [offscreenUrl]
  })
  if (contexts.length) return recordingSession

  const interrupted = {
    status: 'error',
    tabId: recordingSession.tabId,
    title: recordingSession.title,
    message: 'Chrome stopped the recorder while it was saving. Check Your recordings in MeetMind. If this meeting is not listed, start a new recording.'
  }
  await updateSession(interrupted)
  return interrupted
}

async function updateSession(recordingSession) {
  await chrome.storage.local.set({ recordingSession })
  const recording = recordingSession.status === 'recording'
  await chrome.action.setBadgeText({ text: recording ? 'REC' : '' })
  await chrome.action.setBadgeBackgroundColor({ color: recording ? '#9218A4' : '#6B7280' })
  await chrome.action.setTitle({ title: recording ? 'MeetMind is recording this meeting' : 'MeetMind meeting recorder' })
  chrome.tabs.query({ url: ['https://meet.google.com/*', 'https://*.zoom.us/*', 'https://zoom.us/*'] }).then((tabs) => {
    for (const tab of tabs) if (tab.id) chrome.tabs.sendMessage(tab.id, { type: 'SESSION_UPDATED', recordingSession }).catch(() => {})
  }).catch(() => {})
}

async function ensureOffscreenDocument() {
  const url = chrome.runtime.getURL('offscreen.html')
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [url] })
  if (contexts.length) return
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['USER_MEDIA'],
    justification: 'Capture and mix the meeting tab audio and microphone after the user starts recording.'
  })
}

async function startRecording(tabId) {
  const tab = await chrome.tabs.get(tabId)
  if (!isMeetingUrl(tab.url)) throw new Error('Open a Google Meet or Zoom meeting in this Chrome tab first.')
  const { apiBase, authToken } = await chrome.storage.local.get(['apiBase', 'authToken'])
  if (!authToken) throw new Error('Sign in to MeetMind from this extension first.')
  if (!apiBase) throw new Error('Set the MeetMind API address in the extension first.')
  const current = await getSession()
  if (current.status === 'recording' || current.status === 'uploading' || current.status === 'processing') {
    throw new Error('MeetMind is already recording or saving a meeting.')
  }

  // Request the capture stream immediately from the user-triggered extension action.
  const streamIdPromise = chrome.tabCapture.getMediaStreamId({ targetTabId: tabId })
  const streamId = await streamIdPromise
  await ensureOffscreenDocument()
  const result = await chrome.runtime.sendMessage({
    target: 'offscreen',
    type: 'START_CAPTURE',
    streamId,
    tabId,
    meetingName: tab.title || 'Meeting',
    apiBase,
    authToken
  })
  if (!result?.ok) throw new Error(result?.error || 'Could not start meeting audio capture.')
  await updateSession({ status: 'recording', tabId, title: tab.title || 'Meeting', startedAt: Date.now() })
  return { ok: true }
}

async function stopRecording() {
  const current = await getSession()
  if (current.status !== 'recording') return { ok: false, error: 'There is no active MeetMind recording.' }
  const result = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'STOP_CAPTURE' })
  if (!result?.ok) throw new Error(result?.error || 'Could not stop the recording.')
  return { ok: true }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.target === 'offscreen') return false
  if (message?.type === 'GET_STATE') {
    Promise.all([getSessionForUi(), chrome.storage.local.get(['apiBase', 'authToken', 'userEmail'])])
      .then(([recordingSession, auth]) => sendResponse({
        recordingSession,
        signedIn: Boolean(auth.authToken),
        userEmail: auth.userEmail || '',
        apiBase: auth.apiBase || 'http://localhost:8081/api',
        supportedTab: isMeetingUrl(message.tabUrl),
        isCurrentTabRecording: recordingSession.status === 'recording' && recordingSession.tabId === (message.tabId ?? sender.tab?.id)
      }))
      .catch((error) => sendResponse({ error: error.message }))
    return true
  }
  if (message?.type === 'START_RECORDING') {
    startRecording(message.tabId ?? sender.tab?.id).then(sendResponse).catch((error) => sendResponse({ ok: false, error: error.message }))
    return true
  }
  if (message?.type === 'STOP_RECORDING') {
    stopRecording().then(sendResponse).catch((error) => sendResponse({ ok: false, error: error.message }))
    return true
  }
  if (message?.type === 'OFFSCREEN_STATUS') {
    updateSession(message.recordingSession).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }))
    return true
  }
  if (message?.type === 'OPEN_MEETMIND') {
    chrome.tabs.create({ url: APP_URL })
    sendResponse({ ok: true })
  }
})
