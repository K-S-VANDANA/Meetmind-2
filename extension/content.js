(() => {
  if (window.top !== window || document.getElementById('meetmind-recorder-root')) return

  const root = document.createElement('div')
  root.id = 'meetmind-recorder-root'
  root.style.cssText = 'all:initial;position:fixed;right:24px;bottom:24px;z-index:2147483647;'
  const shadow = root.attachShadow({ mode: 'closed' })
  const style = document.createElement('style')
  style.textContent = `
    *{box-sizing:border-box}
    .wrap{font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#29172D}
    .pill{display:flex;align-items:center;gap:10px;padding:8px 10px 8px 9px;border:1px solid rgba(146,24,164,.2);border-radius:999px;background:rgba(255,255,255,.96);box-shadow:0 8px 28px rgba(42,18,48,.2);backdrop-filter:blur(14px)}
    .brand{display:grid;place-items:center;width:28px;height:28px;border-radius:10px;color:white;background:linear-gradient(145deg,#c04bbe,#9218a4);font-size:15px;font-weight:800}
    button{display:flex;align-items:center;gap:7px;min-height:31px;padding:0 12px;border:0;border-radius:999px;color:#fff;background:linear-gradient(135deg,#a92ab6,#761487);font-size:12px;font-weight:700;cursor:pointer}
    button:hover{filter:brightness(.96)} button:disabled{opacity:.6;cursor:wait}
    .stop{background:#a63149}.label{max-width:150px;overflow:hidden;color:#55445a;font-size:11px;font-weight:650;text-overflow:ellipsis;white-space:nowrap}
    .dot{width:8px;height:8px;border-radius:50%;background:#d13c56;animation:pulse 1s infinite}
    .hint{position:absolute;right:0;bottom:calc(100% + 8px);width:250px;padding:10px 12px;border:1px solid rgba(146,24,164,.12);border-radius:12px;color:#49384c;background:#fff;font-size:11px;line-height:1.5;box-shadow:0 8px 25px rgba(42,18,48,.13)}
    @keyframes pulse{50%{opacity:.35;transform:scale(.78)}}
  `
  const wrap = document.createElement('div')
  wrap.className = 'wrap'
  wrap.innerHTML = '<div class="pill"><span class="brand">M</span><span class="label">MeetMind</span><button type="button">Record</button></div>'
  shadow.append(style, wrap)
  document.documentElement.append(root)

  const label = shadow.querySelector('.label')
  const button = shadow.querySelector('button')
  let activeTabId = false
  let sessionState = null
  let hideTimer = null

  function showHint(message) {
    let hint = shadow.querySelector('.hint')
    if (!hint) {
      hint = document.createElement('div')
      hint.className = 'hint'
      wrap.append(hint)
    }
    hint.textContent = message
    clearTimeout(hideTimer)
    hideTimer = setTimeout(() => hint.remove(), 6500)
  }

  async function refresh() {
    try {
      const result = await chrome.runtime.sendMessage({ type: 'GET_STATE', tabUrl: location.href })
      activeTabId = Boolean(result?.supportedTab)
      sessionState = result?.recordingSession || null
      const isCurrentRecording = Boolean(result?.isCurrentTabRecording)
      if (!activeTabId) { root.remove(); return }
      button.disabled = false
      if (isCurrentRecording) {
        label.textContent = 'Recording this meeting'
        button.className = 'stop'
        button.innerHTML = '<span class="dot"></span> Stop'
      } else if (sessionState?.status === 'recording') {
        label.textContent = 'MeetMind is recording'
        button.disabled = true
        button.className = ''
        button.textContent = 'REC'
      } else if (['uploading', 'processing'].includes(sessionState?.status)) {
        label.textContent = sessionState.message || 'Saving meeting…'
        button.disabled = true
        button.className = ''
        button.textContent = sessionState.status === 'processing' ? 'Working' : 'Saving'
      } else if (sessionState?.status === 'done') {
        label.textContent = 'Meeting saved'
        button.disabled = false
        button.className = ''
        button.textContent = 'Done'
      } else {
        label.textContent = 'MeetMind recorder'
        button.className = ''
        button.textContent = 'Use M'
      }
      if (sessionState?.status === 'error') showHint(sessionState.message)
    } catch {
      label.textContent = 'Open MeetMind extension'
      button.disabled = true
    }
  }

  button.addEventListener('click', async () => {
    if (sessionState?.status !== 'recording') {
      showHint('To start, click the MeetMind M icon in Chrome’s toolbar, then choose Start recording.')
      return
    }
    button.disabled = true
    const result = await chrome.runtime.sendMessage({
      type: 'STOP_RECORDING'
    }).catch((error) => ({ ok: false, error: error.message }))
    if (!result?.ok) showHint(result?.error || 'Click the MeetMind extension in the Chrome toolbar, then choose Start recording.')
    await refresh()
  })

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === 'SESSION_UPDATED') {
      sessionState = message.recordingSession
      void refresh()
    }
  })
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.recordingSession) void refresh()
  })
  void refresh()
})()
