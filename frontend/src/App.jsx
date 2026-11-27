import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowLeft,
  Copy,
  Download,
  AudioLines,
  Check,
  CircleHelp,
  Clock3,
  FileAudio2,
  FileText,
  Layers3,
  LockKeyhole,
  LogOut,
  Mail,
  Mic2,
  Sparkles,
  Upload,
  Trash2,
  LoaderCircle,
  Pencil,
  Search,
  Save,
  Settings,
  UsersRound,
} from 'lucide-react'

const API_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')
const TOKEN_KEY = 'meetmind.token'

async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...options.headers,
    },
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.message || body.error || `Request failed (${response.status})`)
  return body
}

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY))
  const [user, setUser] = useState(null)
  const [checkingSession, setCheckingSession] = useState(Boolean(localStorage.getItem(TOKEN_KEY)))
  const [mode, setMode] = useState('login')
  const [values, setValues] = useState({ fullName: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
    const dark = user?.theme === 'DARK' || (user?.theme === 'SYSTEM' && prefersDark)
    document.documentElement.dataset.theme = dark ? 'DARK' : 'LIGHT'
  }, [user?.theme])

  useEffect(() => {
    if (!token) {
      setCheckingSession(false)
      return
    }
    let active = true
    request('/auth/me', { token })
      .then((profile) => active && setUser(profile))
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY)
        if (active) {
          setToken(null)
          setUser(null)
        }
      })
      .finally(() => active && setCheckingSession(false))
    return () => { active = false }
  }, [token])

  function update(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }))
    setError('')
  }

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const endpoint = mode === 'signup' ? '/auth/signup' : '/auth/login'
      const result = await request(endpoint, {
        method: 'POST',
        body: JSON.stringify(values),
      })
      localStorage.setItem(TOKEN_KEY, result.token)
      setUser(result.user)
      setToken(result.token)
    } catch (problem) {
      setError(problem.message)
    } finally {
      setBusy(false)
    }
  }

  function logout() {
    localStorage.removeItem(TOKEN_KEY)
    setToken(null)
    setUser(null)
    setValues({ fullName: '', email: '', password: '' })
    setMode('login')
  }

  if (checkingSession) return <LoadingScreen />
  if (user) return <Workspace user={user} token={token} onUserUpdate={setUser} onLogout={logout} />

  return (
    <main className="auth-layout min-h-screen">
      <section className="intro-panel">
        <div className="brand"><span className="brand-mark"><AudioLines size={21} /></span><span>meetmind</span></div>
        <div className="intro-copy">
          <div className="eyebrow"><Sparkles size={14} /> MEETINGS, MADE CLEAR</div>
          <h1>Be present.<br /><span>We’ll take notes.</span></h1>
          <p>Turn the conversations that move work forward into clear notes, decisions, and next steps.</p>
          <div className="feature-stack">
            <Feature icon={Mic2} title="Your conversations, captured" text="A home for the meetings that matter." />
            <Feature icon={Sparkles} title="Clarity after every call" text="Find the signal in the discussion." />
            <Feature icon={Check} title="Next steps, in focus" text="Leave knowing what happens next." />
          </div>
        </div>
        <div className="intro-footer"><span>Thoughtful notes for thoughtful teams.</span><span>© 2026 MeetMind</span></div>
      </section>

      <section className="form-panel">
        <div className="mobile-brand brand"><span className="brand-mark"><AudioLines size={21} /></span><span>meetmind</span></div>
        <div className="auth-card">
          <div className="auth-heading">
            <span className="form-kicker">YOUR MEETING SPACE</span>
            <h2>{mode === 'signup' ? 'Create your account' : 'Welcome back'}</h2>
            <p>{mode === 'signup' ? 'Start building a clearer picture of every meeting.' : 'Sign in to pick up where your conversations left off.'}</p>
          </div>

          <div className="auth-switch" role="tablist" aria-label="Account access">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'selected' : ''} onClick={() => { setMode('login'); setError('') }}>Sign in</button>
            <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'selected' : ''} onClick={() => { setMode('signup'); setError('') }}>Create account</button>
          </div>

          <form className="auth-form" onSubmit={submit}>
            {mode === 'signup' && <label>Full name<input name="fullName" value={values.fullName} onChange={update} autoComplete="name" placeholder="Your name" maxLength="120" required /></label>}
            <label>Email address<div className="input-wrap"><Mail size={17} /><input name="email" type="email" value={values.email} onChange={update} autoComplete="email" placeholder="you@company.com" maxLength="190" required /></div></label>
            <label>Password<div className="input-wrap"><LockKeyhole size={17} /><input name="password" type="password" value={values.password} onChange={update} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter your password'} minLength={mode === 'signup' ? 8 : undefined} maxLength="72" required /></div></label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="submit-button" type="submit" disabled={busy}>
              {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}
              {!busy && <ArrowRight size={17} />}
            </button>
          </form>
          <div className="secure-note"><LockKeyhole size={14} /> Your account is protected with encrypted passwords.</div>
        </div>
        <div className="form-footer"><CircleHelp size={15} /><span>Need a hand? Your workspace is just getting started.</span></div>
      </section>
    </main>
  )
}

function Feature({ icon: Icon, title, text }) {
  return <div className="feature-row"><span className="feature-icon"><Icon size={17} /></span><div><strong>{title}</strong><span>{text}</span></div></div>
}

function LoadingScreen() {
  return <main className="loading-screen"><span className="brand-mark"><AudioLines size={21} /></span><p>Opening your workspace…</p></main>
}

function Workspace({ user, token, onUserUpdate, onLogout }) {
  const firstName = user.fullName.trim().split(/\s+/)[0] || 'there'
  const [meetings, setMeetings] = useState([])
  const [loadingMeetings, setLoadingMeetings] = useState(true)
  const [selectedFile, setSelectedFile] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const [canProcess, setCanProcess] = useState(false)
  const [processingMessage, setProcessingMessage] = useState('Checking AI processing settings…')
  const [startingMeeting, setStartingMeeting] = useState(null)
  const [loadingDemo, setLoadingDemo] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [dashboard, setDashboard] = useState(null)
  const [historyQuery, setHistoryQuery] = useState('')
  const [historyStatus, setHistoryStatus] = useState('ALL')
  const [activeMeetingId, setActiveMeetingId] = useState(null)
  const [isRecording, setIsRecording] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const inputRef = useRef(null)
  const recorderRef = useRef(null)
  const recordingChunksRef = useRef([])
  const recordingStartedAtRef = useRef(0)

  async function refreshMeetings() {
    setLoadingMeetings(true)
    try {
      setMeetings(await request('/meetings', { token }))
      setProblem('')
    } catch (error) {
      setProblem(error.message)
    } finally {
      setLoadingMeetings(false)
    }
  }

  useEffect(() => { refreshMeetings() }, [token])
  useEffect(() => { request('/dashboard', { token }).then(setDashboard).catch(() => {}) }, [token, meetings.length])

  useEffect(() => {
    request('/meetings/capabilities', { token })
      .then((capabilities) => {
        setCanProcess(capabilities.canProcess)
        setProcessingMessage(capabilities.message || '')
      })
      .catch(() => setProcessingMessage('Restart the backend to load processing settings.'))
  }, [token])

  useEffect(() => {
    if (!meetings.some((meeting) => meeting.status === 'PROCESSING')) return
    const timer = window.setInterval(refreshMeetings, 3000)
    return () => window.clearInterval(timer)
  }, [meetings, token])

  useEffect(() => {
    if (!isRecording) return undefined
    const timer = window.setInterval(() => {
      setRecordingSeconds(Math.floor((Date.now() - recordingStartedAtRef.current) / 1000))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [isRecording])

  useEffect(() => () => {
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null
      recorder.stop()
    }
    recorder?.stream?.getTracks().forEach((track) => track.stop())
  }, [])

  async function startLiveRecording() {
    setProblem('')
    setNotice('')
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setProblem('Live recording is not supported in this browser. Try the latest Chrome, Edge, or Safari, or upload an audio file instead.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((type) => MediaRecorder.isTypeSupported(type))
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      recordingChunksRef.current = []
      recorderRef.current = recorder
      recorder.ondataavailable = (event) => {
        if (event.data?.size) recordingChunksRef.current.push(event.data)
      }
      recorder.onerror = () => {
        stream.getTracks().forEach((track) => track.stop())
        setIsRecording(false)
        setProblem('The microphone recording stopped unexpectedly. Check microphone access and try again.')
      }
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        setIsRecording(false)
        const blob = new Blob(recordingChunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        recordingChunksRef.current = []
        if (!blob.size) {
          setProblem('No audio was captured. Check your microphone and try again.')
          return
        }
        const extension = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm'
        const file = new File([blob], `meetmind-recording-${new Date().toISOString().replace(/[:.]/g, '-')}.${extension}`, {
          type: blob.type,
          lastModified: Date.now(),
        })
        chooseFile(file)
        setNotice('Recording stopped. Upload it to add the meeting to your library, then select Process to create notes.')
      }
      recorder.start(1000)
      recordingStartedAtRef.current = Date.now()
      setRecordingSeconds(0)
      setIsRecording(true)
    } catch (error) {
      const message = error.name === 'NotAllowedError'
        ? 'Microphone access was blocked. Allow microphone access for this site in your browser settings, then try again.'
        : error.name === 'NotFoundError'
          ? 'No microphone was found. Connect a microphone or upload an audio file instead.'
          : 'MeetMind could not start the microphone. Check browser permissions and try again.'
      setProblem(message)
    }
  }

  function stopLiveRecording() {
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') recorder.stop()
  }

  function chooseFile(file) {
    setProblem('')
    setNotice('')
    if (!file) { setSelectedFile(null); return }
    const allowed = /\.(mp3|wav|m4a|aac|ogg|webm|flac)$/i
    if (!allowed.test(file.name)) {
      setProblem('Choose an MP3, WAV, M4A, AAC, OGG, WebM, or FLAC audio file.')
      setSelectedFile(null)
      return
    }
    if (file.size > 200 * 1024 * 1024) {
      setProblem('This file is larger than the 200 MB upload limit.')
      setSelectedFile(null)
      return
    }
    setSelectedFile(file)
  }

  function sendFile(file) {
    return new Promise((resolve, reject) => {
      const data = new FormData()
      data.append('file', file)
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${API_URL}/meetings`)
      xhr.setRequestHeader('Authorization', `Bearer ${token}`)
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) setUploadProgress(Math.round((event.loaded / event.total) * 100))
      }
      xhr.onload = () => {
        const body = JSON.parse(xhr.responseText || '{}')
        if (xhr.status >= 200 && xhr.status < 300) resolve(body)
        else reject(new Error(body.message || body.error || `Upload failed (${xhr.status})`))
      }
      xhr.onerror = () => reject(new Error('Could not reach MeetMind. Check that the backend is running.'))
      xhr.send(data)
    })
  }

  async function uploadSelected() {
    if (!selectedFile) {
      inputRef.current?.click()
      return
    }
    setUploading(true)
    setUploadProgress(0)
    setNotice('')
    setProblem('')
    try {
      const added = await sendFile(selectedFile)
      setMeetings((current) => [added, ...current])
      setNotice('Recording uploaded. Select Process when you are ready to create its transcript and meeting notes.')
      setSelectedFile(null)
      if (inputRef.current) inputRef.current.value = ''
    } catch (error) {
      setProblem(error.message)
    } finally {
      setUploading(false)
    }
  }

  async function removeMeeting(id) {
    if (!window.confirm('Delete this recording and its meeting data? This can’t be undone.')) return
    setProblem('')
    try {
      await request(`/meetings/${id}`, { method: 'DELETE', token })
      setMeetings((current) => current.filter((meeting) => meeting.id !== id))
    } catch (error) {
      setProblem(error.message)
    }
  }

  async function startProcessing(id) {
    setProblem('')
    setNotice('')
    setStartingMeeting(id)
    try {
      await request(`/meetings/${id}/process`, { method: 'POST', token })
      setMeetings((current) => current.map((meeting) => meeting.id === id ? { ...meeting, status: 'PROCESSING' } : meeting))
      setNotice('Processing queued. Groq will transcribe the audio and create meeting notes. The status below will update when it finishes.')
    } catch (error) {
      setProblem(error.message)
    } finally {
      setStartingMeeting(null)
    }
  }

  async function addDemoMeeting() {
    setLoadingDemo(true)
    setProblem('')
    try {
      const demo = await request('/demo/meeting', { method: 'POST', token })
      setMeetings((current) => current.some((item) => item.id === demo.id) ? current : [demo, ...current])
      setNotice('A fictional, clearly labeled sample meeting was added to your library.')
    } catch (error) { setProblem(error.message) }
    finally { setLoadingDemo(false) }
  }

  if (activeMeetingId) {
    return <MeetingDetailView meetingId={activeMeetingId} token={token} onBack={() => { setActiveMeetingId(null); refreshMeetings() }} />
  }
  if (showSettings) return <SettingsView token={token} onBack={() => setShowSettings(false)} onUserUpdate={onUserUpdate} />
  const visibleMeetings = meetings.filter((meeting) => {
    const matchesText = `${meeting.title} ${meeting.originalFilename || ''}`.toLowerCase().includes(historyQuery.toLowerCase())
    return matchesText && (historyStatus === 'ALL' || meeting.status === historyStatus)
  })

  return (
    <main className="workspace-page min-h-screen">
      <header className="workspace-header">
        <div className="brand"><span className="brand-mark"><AudioLines size={21} /></span><span>meetmind</span></div>
        <div className="header-actions"><span className="user-chip"><span className="avatar">{firstName.charAt(0).toUpperCase()}</span><span>{user.fullName}</span></span><button className="settings-button" onClick={() => setShowSettings(true)}><Settings size={15} /><span>Settings</span></button><button className="logout-button" onClick={onLogout}><LogOut size={16} /><span>Sign out</span></button></div>
      </header>
      <section className="workspace-content">
        <div className="welcome-row"><div><div className="eyebrow"><Sparkles size={14} /> YOUR WORKSPACE</div><h1>Good to have you here, {firstName}.</h1><p>Your meeting space is ready. Upload a recording to add your first meeting.</p></div><div className="today-pill"><Clock3 size={15} /> Your notes, all in one place</div></div>
        <div className="stat-grid"><StatCard label="MEETINGS" value={dashboard?.totalMeetings ?? 0} helper="In your library" /><StatCard label="RECORDING TIME" value={formatDuration(dashboard?.totalDurationSeconds || 0)} helper="Processed recordings" /><StatCard label="OPEN ACTIONS" value={dashboard?.pendingActionItems ?? 0} helper="Need your attention" /><StatCard label="IN PROGRESS" value={dashboard?.processingMeetings ?? 0} helper="Being analyzed" /></div>
        <div className="workspace-grid">
          <article className="library-card">
            <div className="library-heading"><div><span className="form-kicker">MEETING LIBRARY</span><h2>Your recordings</h2></div><span className="meeting-count">{meetings.length} {meetings.length === 1 ? 'recording' : 'recordings'}</span></div>
            <div className={`live-recording${isRecording ? ' is-recording' : ''}`}>
              <span className="live-recording-icon"><Mic2 size={19} /></span>
              <div className="live-recording-copy"><strong>Record a meeting live</strong><span>Capture audio from your microphone in this browser.</span></div>
              {isRecording && <span className="recording-timer" aria-live="polite"><i /> REC&nbsp; {formatClock(recordingSeconds)}</span>}
              <button className={`record-button${isRecording ? ' stop-record-button' : ''}`} type="button" onClick={isRecording ? stopLiveRecording : startLiveRecording} disabled={uploading || Boolean(selectedFile)}>
                {isRecording ? <><span className="record-stop-icon" /> Stop recording</> : <><Mic2 size={15} /> Start recording</>}
              </button>
            </div>
            <div className="upload-panel" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); chooseFile(event.dataTransfer.files?.[0]) }}>
              <input ref={inputRef} className="visually-hidden" type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm,.flac" onChange={(event) => chooseFile(event.target.files?.[0])} />
              <span className="upload-icon"><Upload size={20} /></span>
              <div className="upload-copy"><strong>{selectedFile ? selectedFile.name : 'Or Add an existing recording'}</strong><span>{selectedFile ? `${(selectedFile.size / (1024 * 1024)).toFixed(1)} MB · Ready to upload` : 'MP3, WAV, M4A, AAC, OGG, WebM, or FLAC · up to 200 MB'}</span></div>
              <button className="upload-button" type="button" onClick={selectedFile ? uploadSelected : () => inputRef.current?.click()} disabled={uploading}>
                {uploading ? <><LoaderCircle size={16} className="spin" /> {uploadProgress}%</> : <><Upload size={15} /> {selectedFile ? 'Upload file' : 'Choose file'}</>}
              </button>
            </div>
            {uploading && <div className="progress-track" aria-label={`Upload ${uploadProgress}% complete`}><span style={{ width: `${uploadProgress}%` }} /></div>}
            {problem && <div className="meeting-message error-message" role="alert">{problem}</div>}
            {notice && <div className="meeting-message success-message" role="status">{notice}</div>}
            <div className="processing-note"><Sparkles size={15} /><span>Your uploaded recording is stored in your account. {processingMessage || 'AI processing is ready.'} Selecting Process sends the recording to Groq for transcription and the transcript to Groq for meeting notes. Groq may retain inference data for up to 30 days unless Zero Data Retention is enabled in its console.</span></div>
            {!canProcess && <button className="demo-button" type="button" onClick={addDemoMeeting} disabled={loadingDemo}><Sparkles size={15} />{loadingDemo ? 'Adding sample…' : 'Explore a sample meeting'}</button>}
            <div className="meeting-list-heading"><strong>Recent recordings</strong><div className="history-controls"><label><Search size={14} /><input aria-label="Search meetings" placeholder="Search" value={historyQuery} onChange={(event) => setHistoryQuery(event.target.value)} /></label><select aria-label="Filter meetings by status" value={historyStatus} onChange={(event) => setHistoryStatus(event.target.value)}><option value="ALL">All status</option><option value="UPLOADED">Uploaded</option><option value="PROCESSING">Processing</option><option value="COMPLETED">Completed</option><option value="FAILED">Failed</option></select><button type="button" onClick={refreshMeetings} disabled={loadingMeetings}>{loadingMeetings ? 'Loading…' : 'Refresh'}</button></div></div>
            {loadingMeetings ? <div className="list-loading">Loading your recordings…</div> : meetings.length === 0 ? <div className="list-empty"><FileAudio2 size={20} /><span>Your recordings will appear here after upload.</span></div> : visibleMeetings.length === 0 ? <div className="list-empty"><Search size={18} /><span>No meetings match those filters.</span></div> : (
              <div className="meeting-list">{visibleMeetings.map((meeting) => <div className="meeting-row" key={meeting.id}><span className="meeting-file-icon"><FileAudio2 size={17} /></span><button type="button" className="meeting-file-info meeting-open" onClick={() => setActiveMeetingId(meeting.id)}><strong>{meeting.title}{meeting.demo && <span className="demo-pill">SAMPLE</span>}</strong><span>{meeting.originalFilename || 'Sample content'} · {new Date(meeting.createdAt).toLocaleDateString()}</span></button><span className={`status-pill status-${meeting.status.toLowerCase()}`}>{meeting.status.toLowerCase()}</span>{meeting.status === 'UPLOADED' || meeting.status === 'FAILED' ? <button type="button" className="process-meeting" disabled={!canProcess || startingMeeting === meeting.id} title={canProcess ? 'Send audio to Groq for transcription and meeting notes' : processingMessage} onClick={() => startProcessing(meeting.id)}>{startingMeeting === meeting.id ? 'Starting…' : 'Process'}</button> : meeting.status === 'PROCESSING' ? <span className="process-running"><LoaderCircle size={14} className="spin" /> Working</span> : null}<button type="button" className="delete-meeting" aria-label={`Delete ${meeting.title}`} onClick={() => removeMeeting(meeting.id)}><Trash2 size={15} /></button></div>)}</div>
            )}
          </article>
          <aside className="side-note"><div className="side-note-icon"><Sparkles size={18} /></div><span className="form-kicker">BUILT FOR FOCUS</span><h3>Stay in the conversation.</h3><p>MeetMind is being built to help you spend less time writing notes and more time contributing.</p><div className="note-rule" /><span className="note-caption">SIGNED IN AS</span><strong>{user.email}</strong></aside>
        </div>
      </section>
    </main>
  )
}

function SettingsView({ token, onBack, onUserUpdate }) {
  const [profile, setProfile] = useState(null)
  const [profileDraft, setProfileDraft] = useState({ fullName: '', email: '' })
  const [theme, setTheme] = useState('SYSTEM')
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function loadSettings() {
    try {
      const data = await request('/settings', { token })
      setProfile(data)
      setProfileDraft({ fullName: data.fullName, email: data.email })
      setTheme(data.theme)
    } catch (problem) { setError(problem.message) }
  }
  useEffect(() => { loadSettings() }, [token])

  async function saveProfile(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    try {
      const updated = await request('/settings/profile', { method: 'PUT', token, body: JSON.stringify(profileDraft) })
      setProfile(updated); onUserUpdate(updated); setMessage('Profile saved.')
    } catch (problem) { setError(problem.message) }
    finally { setBusy(false) }
  }

  async function saveTheme(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    try {
      const updated = await request('/settings/theme', { method: 'PATCH', token, body: JSON.stringify({ theme }) })
      setProfile(updated); onUserUpdate(updated); setMessage('Appearance preference saved.')
    } catch (problem) { setError(problem.message) }
    finally { setBusy(false) }
  }

  async function savePassword(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    if (passwords.newPassword !== passwords.confirmPassword) { setError('The new passwords do not match.'); setBusy(false); return }
    try {
      await request('/settings/password', { method: 'PUT', token, body: JSON.stringify({ currentPassword: passwords.currentPassword, newPassword: passwords.newPassword }) })
      setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' }); setMessage('Password updated.')
    } catch (problem) { setError(problem.message) }
    finally { setBusy(false) }
  }

  return (
    <main className="workspace-page min-h-screen">
      <header className="workspace-header"><button className="back-button" onClick={onBack}><ArrowLeft size={16} /> Workspace</button><div className="brand"><span className="brand-mark"><AudioLines size={21} /></span><span>meetmind</span></div><span /></header>
      <section className="settings-content"><div className="eyebrow"><Settings size={14} /> PREFERENCES</div><h1>Settings</h1><p className="settings-intro">Manage your profile, password, and appearance.</p>{!profile && !error ? <p>Loading settings…</p> : null}{error && <div className="meeting-message error-message">{error}</div>}{message && <div className="meeting-message success-message" role="status">{message}</div>}
        <form className="settings-card" onSubmit={saveProfile}><span className="form-kicker">PROFILE</span><label>Full name<input required maxLength="120" value={profileDraft.fullName} onChange={(event) => setProfileDraft((current) => ({ ...current, fullName: event.target.value }))} /></label><label>Email address<input required type="email" maxLength="190" value={profileDraft.email} onChange={(event) => setProfileDraft((current) => ({ ...current, email: event.target.value }))} /></label><button className="outline-button" disabled={busy || !profile}>Save profile</button></form>
        <form className="settings-card" onSubmit={saveTheme}><span className="form-kicker">APPEARANCE</span><label>Theme<select value={theme} onChange={(event) => setTheme(event.target.value)}><option value="SYSTEM">Use device setting</option><option value="LIGHT">Light</option><option value="DARK">Dark</option></select></label><button className="outline-button" disabled={busy || !profile}>Save appearance</button></form>
        <form className="settings-card" onSubmit={savePassword}><span className="form-kicker">PASSWORD</span><label>Current password<input required type="password" autoComplete="current-password" value={passwords.currentPassword} onChange={(event) => setPasswords((current) => ({ ...current, currentPassword: event.target.value }))} /></label><label>New password<input required type="password" minLength="8" maxLength="72" autoComplete="new-password" value={passwords.newPassword} onChange={(event) => setPasswords((current) => ({ ...current, newPassword: event.target.value }))} /></label><label>Confirm new password<input required type="password" minLength="8" maxLength="72" autoComplete="new-password" value={passwords.confirmPassword} onChange={(event) => setPasswords((current) => ({ ...current, confirmPassword: event.target.value }))} /></label><button className="outline-button" disabled={busy}>Update password</button></form>
      </section>
    </main>
  )
}

function StatCard({ label, value, helper }) {
  return <article className="stat-card"><span>{label}</span><strong>{value}</strong><small>{helper}</small></article>
}

function MeetingDetailView({ meetingId, token, onBack }) {
  const [meeting, setMeeting] = useState(null)
  const [tab, setTab] = useState('summary')
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [followupDraft, setFollowupDraft] = useState('')
  const [savingFollowup, setSavingFollowup] = useState(false)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [actionDrafts, setActionDrafts] = useState({})

  async function loadMeeting() {
    try {
      const data = await request(`/meetings/${meetingId}`, { token })
      setMeeting(data)
      setTitleDraft(data.title)
      setFollowupDraft(data.followupEmail || '')
      setActionDrafts(Object.fromEntries((data.actionItems || []).map((item) => [item.id, {
        description: item.description, ownerLabel: item.ownerLabel || '', dueText: item.dueText || '',
        dueDate: item.dueDate || '', priority: item.priority, completed: item.completed,
      }])))
      setError('')
    } catch (problem) { setError(problem.message) }
  }

  useEffect(() => { loadMeeting() }, [meetingId, token])
  useEffect(() => {
    if (meeting?.status !== 'PROCESSING') return
    const timer = window.setInterval(loadMeeting, 3000)
    return () => window.clearInterval(timer)
  }, [meeting?.status, meetingId, token])

  async function updateTitle() {
    try {
      await request(`/meetings/${meetingId}/title`, { method: 'PATCH', token, body: JSON.stringify({ title: titleDraft }) })
      setEditingTitle(false)
      await loadMeeting()
    } catch (problem) { setError(problem.message) }
  }

  async function saveFollowup() {
    setSavingFollowup(true)
    try {
      await request(`/meetings/${meetingId}/followup-email`, { method: 'PUT', token, body: JSON.stringify({ body: followupDraft }) })
      setError('')
    } catch (problem) { setError(problem.message) }
    finally { setSavingFollowup(false) }
  }

  async function saveAction(actionId) {
    const draft = actionDrafts[actionId]
    try {
      await request(`/meetings/${meetingId}/actions/${actionId}`, { method: 'PATCH', token, body: JSON.stringify(draft) })
      await loadMeeting()
    } catch (problem) { setError(problem.message) }
  }

  async function addAction() {
    try {
      await request(`/meetings/${meetingId}/actions`, { method: 'POST', token, body: JSON.stringify({ description: 'New action item', ownerLabel: '', dueText: '', dueDate: null, priority: 'MEDIUM', completed: false }) })
      await loadMeeting()
    } catch (problem) { setError(problem.message) }
  }

  async function removeAction(actionId) {
    try {
      await request(`/meetings/${meetingId}/actions/${actionId}`, { method: 'DELETE', token })
      await loadMeeting()
    } catch (problem) { setError(problem.message) }
  }

  async function downloadExport(kind) {
    try {
      const response = await fetch(`${API_URL}/meetings/${meetingId}/export.${kind}`, { headers: { Authorization: `Bearer ${token}` } })
      if (!response.ok) {
        const body = await response.json().catch(() => ({}))
        throw new Error(body.message || `Export failed (${response.status})`)
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${safeDownloadName(meeting?.title || 'meeting')}.${kind}`
      link.click()
      URL.revokeObjectURL(url)
    } catch (problem) { setError(problem.message) }
  }

  async function copyFollowup() {
    try { await navigator.clipboard.writeText(followupDraft) }
    catch { setError('Clipboard access is unavailable in this browser.') }
  }

  function setActionDraft(id, key, value) {
    setActionDrafts((current) => ({ ...current, [id]: { ...current[id], [key]: value } }))
  }

  const transcript = meeting?.transcript?.fullText || ''
  const transcriptPieces = search.trim() ? transcript.split(new RegExp(`(${escapeRegExp(search.trim())})`, 'ig')) : [transcript]

  if (!meeting) return <main className="detail-loading"><button className="back-button" onClick={onBack}><ArrowLeft size={16} /> All meetings</button>{error ? <div className="form-error">{error}</div> : <p>Opening meeting…</p>}</main>

  return (
    <main className="workspace-page min-h-screen">
      <header className="workspace-header detail-header"><button className="back-button" onClick={onBack}><ArrowLeft size={16} /> All meetings</button><div className="brand"><span className="brand-mark"><AudioLines size={21} /></span><span>meetmind</span></div><div className="detail-exports"><button onClick={() => downloadExport('txt')}><Download size={15} /> TXT</button><button onClick={() => downloadExport('pdf')}><Download size={15} /> PDF</button></div></header>
      <section className="detail-content">
        <div className="detail-title-row"><div><span className="form-kicker">MEETING DETAILS</span><div className="title-edit-row">{editingTitle ? <><input className="title-input" value={titleDraft} maxLength={200} onChange={(event) => setTitleDraft(event.target.value)} /><button className="icon-save" onClick={updateTitle} aria-label="Save title"><Save size={16} /></button></> : <><h1>{meeting.title}</h1><button className="icon-save" onClick={() => setEditingTitle(true)} aria-label="Rename meeting"><Pencil size={15} /></button></>}</div><p>{meeting.originalFilename} · {meeting.createdAt ? new Date(meeting.createdAt).toLocaleString() : ''}</p></div><span className={`status-pill status-${meeting.status.toLowerCase()}`}>{meeting.status.toLowerCase()}</span></div>
        {meeting.processingJob?.status === 'FAILED' && <div className="meeting-message error-message">{meeting.processingJob.errorMessage || 'Processing failed. Check your API keys and try again.'}</div>}
        {error && <div className="meeting-message error-message" role="alert">{error}</div>}
        <nav className="detail-tabs" aria-label="Meeting sections">{[['summary','Summary'],['transcript','Transcript'],['actions','Action items'],['followup','Follow-up email']].map(([id,label]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}{id === 'actions' && meeting.actionItems?.length > 0 ? <span>{meeting.actionItems.length}</span> : null}</button>)}</nav>
        {tab === 'summary' && <div className="detail-summary-layout"><article className="detail-main-card"><span className="form-kicker">EXECUTIVE SUMMARY</span><p className="executive-text">{meeting.executiveSummary || (meeting.status === 'PROCESSING' ? 'Your recording is being transcribed and analyzed.' : 'This recording has not been processed yet.')}</p>{meeting.detailedSummary && <><div className="section-divider"/><span className="form-kicker">DETAILED NOTES</span><p className="detail-paragraph">{meeting.detailedSummary}</p></>}{(meeting.keyPoints?.length || 0) > 0 && <SummaryList title="Key discussion points" items={meeting.keyPoints} />}{(meeting.decisions?.length || 0) > 0 && <SummaryList title="Decisions" items={meeting.decisions} />}{(meeting.takeaways?.length || 0) > 0 && <SummaryList title="Takeaways" items={meeting.takeaways} />}</article><aside className="detail-side-card"><span className="form-kicker">PROCESSING</span><strong>{meeting.status === 'COMPLETED' ? 'Analysis complete' : meeting.status === 'PROCESSING' ? `${meeting.processingJob?.progressPercent || 0}% · ${meeting.processingJob?.stage?.toLowerCase() || 'processing'}` : meeting.status.toLowerCase()}</strong><p>Speaker labels appear only when the transcription provider returns them. MeetMind does not identify real people by voice.</p><div className="section-divider"/><span className="form-kicker">RECORDING</span><span className="side-filename">{meeting.originalFilename}</span>{meeting.durationSeconds ? <span className="duration-text">{formatDuration(meeting.durationSeconds)}</span> : null}</aside></div>}
        {tab === 'transcript' && <article className="detail-main-card transcript-card"><div className="transcript-heading"><div><span className="form-kicker">TRANSCRIPT</span><h2>{meeting.transcript ? `${meeting.transcript.provider}${meeting.transcript.language ? ` · ${meeting.transcript.language}` : ''}` : 'No transcript yet'}</h2></div>{transcript && <label className="transcript-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search transcript" /></label>}</div>{!transcript ? <p className="detail-paragraph">{meeting.status === 'PROCESSING' ? 'Transcription is in progress.' : 'Process this recording to create a transcript.'}</p> : <div className="transcript-text">{transcriptPieces.map((piece, index) => search && index % 2 === 1 ? <mark key={index}>{piece}</mark> : <span key={index}>{piece}</span>)}</div>}</article>}
        {tab === 'actions' && <article className="detail-main-card"><div className="transcript-heading"><div><span className="form-kicker">ACTION ITEMS</span><h2>What happens next</h2></div><button className="outline-button" onClick={addAction}><span>＋</span> Add action</button></div>{meeting.actionItems?.length ? <div className="action-list">{meeting.actionItems.map((action) => { const draft = actionDrafts[action.id] || action; return <div className="action-edit-card" key={action.id}><label className="action-check"><input type="checkbox" checked={Boolean(draft.completed)} onChange={(event) => setActionDraft(action.id,'completed',event.target.checked)} /><span>{draft.completed ? 'Completed' : 'Open'}</span></label><textarea value={draft.description || ''} onChange={(event) => setActionDraft(action.id,'description',event.target.value)} rows={2} /><div className="action-fields"><label>Owner<input value={draft.ownerLabel || ''} onChange={(event) => setActionDraft(action.id,'ownerLabel',event.target.value)} placeholder="Not identified" /></label><label>Deadline<input value={draft.dueText || ''} onChange={(event) => setActionDraft(action.id,'dueText',event.target.value)} placeholder="Not stated" /></label><label>Priority<select value={draft.priority || 'MEDIUM'} onChange={(event) => setActionDraft(action.id,'priority',event.target.value)}><option>LOW</option><option>MEDIUM</option><option>HIGH</option></select></label><button className="small-save" onClick={() => saveAction(action.id)}><Save size={14} /> Save</button><button className="small-save" onClick={() => removeAction(action.id)} aria-label="Delete action item"><Trash2 size={14} /></button></div><small>Extraction confidence: {action.confidence?.toLowerCase() || 'unknown'}</small></div>})}</div> : <p className="detail-paragraph">No action items were extracted yet. Add one manually, or process the recording to extract suggested actions.</p>}</article>}
        {tab === 'followup' && <article className="detail-main-card followup-card"><div className="transcript-heading"><div><span className="form-kicker">FOLLOW-UP</span><h2>Email draft</h2></div><button className="outline-button" onClick={copyFollowup} disabled={!followupDraft}><Copy size={15} /> Copy</button></div><textarea className="followup-editor" value={followupDraft} onChange={(event) => setFollowupDraft(event.target.value)} placeholder="Process the recording to draft a follow-up email." rows={15} /><button className="submit-button followup-save" onClick={saveFollowup} disabled={savingFollowup || !followupDraft}>{savingFollowup ? 'Saving…' : 'Save email draft'}<Save size={15} /></button></article>}
      </section>
    </main>
  )
}

function SummaryList({ title, items }) {
  if (!items?.length) return null
  return <section className="summary-list"><span className="form-kicker">{title.toUpperCase()}</span><ul>{items.map((item,index) => <li key={`${index}-${item}`}>{item}</li>)}</ul></section>
}

function safeDownloadName(title) { return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'meeting' }
function escapeRegExp(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }
function formatDuration(totalSeconds) { const minutes = Math.floor(totalSeconds / 60); return `${Math.floor(minutes / 60)}h ${minutes % 60}m` }
function formatClock(totalSeconds) { return `${String(Math.floor(totalSeconds / 60)).padStart(2, '0')}:${String(totalSeconds % 60).padStart(2, '0')}` }
