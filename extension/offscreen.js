let recorder = null
let tabStream = null
let microphoneStream = null
let audioContext = null
let chunks = []
let currentTabId = null
let meetingName = 'Meeting'
let currentApiBase = 'http://localhost:8081/api'
let currentAuthToken = null
let finalizing = false

function report(recordingSession) {
  chrome.runtime.sendMessage({ type: 'OFFSCREEN_STATUS', recordingSession }).catch(() => {})
}

function stopTracks(stream) {
  stream?.getTracks().forEach((track) => track.stop())
}

async function startCapture(streamId, tabId, title, apiBase, authToken) {
  if (recorder && recorder.state !== 'inactive') return { ok: false, error: 'A recording is already active.' }
  finalizing = false
  chunks = []
  currentTabId = tabId
  meetingName = title || 'Meeting'
  currentApiBase = apiBase || 'http://localhost:8081/api'
  currentAuthToken = authToken || null

  try {
    tabStream = await navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
      video: false
    })
    microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
    audioContext = new AudioContext()
    const mixed = audioContext.createMediaStreamDestination()
    const meetingAudio = audioContext.createMediaStreamSource(tabStream)
    const microphoneAudio = audioContext.createMediaStreamSource(microphoneStream)
    meetingAudio.connect(mixed)
    meetingAudio.connect(audioContext.destination)
    microphoneAudio.connect(mixed)

    const mimeType = ['audio/webm;codecs=opus', 'audio/webm'].find((type) => MediaRecorder.isTypeSupported(type))
    recorder = new MediaRecorder(mixed.stream, {
      ...(mimeType ? { mimeType } : {}),
      audioBitsPerSecond: 48000
    })
    recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data) }
    recorder.onerror = () => { void stopAndUpload('The browser stopped capturing audio unexpectedly.') }
    recorder.onstop = () => { void uploadRecording() }
    recorder.start(1000)
    await audioContext.resume()
    return { ok: true }
  } catch (error) {
    stopTracks(tabStream)
    stopTracks(microphoneStream)
    tabStream = null
    microphoneStream = null
    await audioContext?.close().catch(() => {})
    audioContext = null
    const detail = error.name === 'NotAllowedError'
      ? 'Microphone access was denied. Allow microphone access for MeetMind Meeting Recorder in Chrome, then try again.'
      : error.name === 'NotFoundError'
        ? 'No microphone was found. Connect a microphone and try again.'
        : error.name === 'NotReadableError'
          ? 'The microphone is busy in another app. Close other audio apps and try again.'
          : error.message || 'Check Chrome microphone permissions and try again.'
    return { ok: false, error: detail }
  }
}

async function stopAndUpload(reason = '') {
  if (finalizing) return { ok: true }
  if (!recorder || recorder.state === 'inactive') return { ok: false, error: 'There is no active recording.' }
  finalizing = true
  if (reason) report({ status: 'uploading', tabId: currentTabId, title: meetingName, message: reason })
  recorder.stop()
  return { ok: true }
}

function safeSlug(value) {
  return String(value || 'meeting').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 55) || 'meeting'
}

function uploadAudio(url, token, form) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', url)
    request.setRequestHeader('Authorization', `Bearer ${token}`)
    request.timeout = 300000
    request.upload.addEventListener('progress', (event) => {
      if (!event.lengthComputable) return
      const percent = Math.min(100, Math.round((event.loaded / event.total) * 100))
      report({ status: 'uploading', tabId: currentTabId, title: meetingName, message: `Uploading recording to MeetMind… ${percent}%` })
    })
    request.addEventListener('load', () => {
      let result = request.response
      if (!result || typeof result !== 'object') {
        try { result = JSON.parse(request.responseText || '{}') } catch { result = {} }
      }
      if (request.status >= 200 && request.status < 300) resolve(result)
      else reject(new Error(result.message || result.error || `Upload failed (${request.status})`))
    })
    request.addEventListener('error', () => reject(new Error('Network error while uploading. Check that the MeetMind Docker backend is running.')))
    request.addEventListener('timeout', () => reject(new Error('Upload timed out after 5 minutes. Check your connection and try recording a shorter meeting.')))
    request.addEventListener('abort', () => reject(new Error('Upload was interrupted. Keep Chrome open while MeetMind saves recordings.')))
    request.send(form)
  })
}

async function uploadRecording() {
  stopTracks(tabStream)
  stopTracks(microphoneStream)
  await audioContext?.close().catch(() => {})
  tabStream = null
  microphoneStream = null
  audioContext = null
  const blob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' })
  chunks = []
  recorder = null
  if (!blob.size) {
    report({ status: 'error', tabId: currentTabId, title: meetingName, message: 'No meeting audio was captured.' })
    return
  }
  const maxBytes = 200 * 1024 * 1024
  if (blob.size > maxBytes) {
    report({ status: 'error', tabId: currentTabId, title: meetingName, message: 'This recording exceeds MeetMind’s 200 MB limit. Shorten the meeting and try again.' })
    return
  }

  try {
    report({ status: 'uploading', tabId: currentTabId, title: meetingName, message: 'Preparing the recording for upload…' })
    // Offscreen documents expose chrome.runtime, but not chrome.storage. The
    // service worker passes the signed-in API details when recording starts.
    if (!currentAuthToken) throw new Error('Your MeetMind session expired. Sign in again in the extension and retry the recording.')

    const now = new Date()
    const filename = `${safeSlug(meetingName)}-${now.toISOString().replace(/[:.]/g, '-')}.webm`
    const form = new FormData()
    form.append('file', blob, filename)
    report({ status: 'uploading', tabId: currentTabId, title: meetingName, message: 'Uploading recording to MeetMind… 0%' })
    const meeting = await uploadAudio(`${currentApiBase.replace(/\/$/, '')}/meetings`, currentAuthToken, form)

    report({ status: 'processing', tabId: currentTabId, title: meeting.title || meetingName, meetingId: meeting.id, message: 'Recording saved. Starting its transcript and notes…' })
    const process = await fetch(`${currentApiBase.replace(/\/$/, '')}/meetings/${meeting.id}/process`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${currentAuthToken}` }
    })
    if (!process.ok) {
      const result = await process.json().catch(() => ({}))
      throw new Error(`Recording saved, but processing did not start: ${result.message || result.error || `HTTP ${process.status}`}. Open MeetMind and select Process.`)
    }
    report({ status: 'done', tabId: currentTabId, title: meeting.title || meetingName, meetingId: meeting.id, message: 'Recording saved and processing has started.' })
  } catch (error) {
    report({ status: 'error', tabId: currentTabId, title: meetingName, message: error.message || 'Could not save the recording. Check that MeetMind is running.' })
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.target !== 'offscreen') return false
  if (message.type === 'START_CAPTURE') {
    startCapture(message.streamId, message.tabId, message.meetingName, message.apiBase, message.authToken).then(sendResponse)
    return true
  }
  if (message.type === 'STOP_CAPTURE') {
    stopAndUpload().then(sendResponse)
    return true
  }
  return false
})
