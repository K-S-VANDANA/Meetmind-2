# MeetMind

MeetMind turns meeting recordings into searchable transcripts, summaries, decisions, action items, and a follow-up email draft. It includes a React web app, a Java 21 / Spring Boot API, and MySQL storage.

## What works

- JWT signup, sign-in, session restore, and sign-out; passwords are stored with BCrypt.
- Per-account audio upload, meeting library, status, delete, and title editing.
- Asynchronous processing: FFmpeg prepares long recordings, Groq transcribes them and returns structured summaries and actions.
- Meeting detail view with transcript search, summary sections, action status editing, follow-up email editing, and TXT/PDF export.
- Dashboard counts and duration totals, profile/theme settings, and a clearly labelled fictional sample meeting.
- Demo mode can be used without provider keys to explore the UI. Real transcription and analysis use the Groq API key.

## Requirements

- Docker Desktop (for MySQL, or for the full stack)
- Java 21 and Maven (for running the API locally)
- Node.js 20+ and npm (for running the frontend locally)
- FFmpeg/FFprobe for local API runs that need long-file conversion and duration metadata. The backend Docker image installs FFmpeg.
- Groq API key for live processing. Keep it in `.env`; never commit the file.

## Configure and start the database

From the project root:

```sh
cp .env.example .env
```

Edit `.env`: replace the example JWT and database passwords, then add `GROQ_API_KEY` for live processing. MySQL uses host port `3307` because `3306` is commonly occupied on macOS. Start it:

```sh
docker compose up -d db
docker compose ps
```

Wait for the `meetmind-db-1` health status to become `healthy`.

## Run locally (recommended while developing)

Open three terminals from the project root.

Backend terminal:

```sh
cd backend
set -a
source ../.env
set +a
export STORAGE_DIR=../data/uploads
mvn spring-boot:run
```

Frontend terminal:

```sh
cd frontend
npm install
npm run dev
```

Open the URL Vite prints (normally `http://localhost:5173`). The frontend proxies `/api` requests to the backend at `http://localhost:8080`.

To stop a previously launched Spring app, focus its terminal and press **Ctrl+C** before starting another copy; otherwise port `8080` will already be in use.

## Run the full stack in Docker

After creating `.env` and starting Docker Desktop:

```sh
docker compose up --build
```

Open `http://localhost:5174`. The API is available at `http://localhost:8081`; MySQL remains published at `localhost:3307` for local tools. The Docker host ports avoid the `5173` and `8080` ports used by the local development setup. Use `docker compose down` to stop containers. Uploaded files live in the named Docker volume `uploads`; the MySQL data lives in `dbdata`.

## Process a recording

1. Create an account or sign in.
2. Upload an MP3, WAV, M4A, AAC, OGG, WebM, or FLAC audio recording (maximum 200 MB).
3. Select **Process**. The job runs in the background; the library refreshes status while it works.
4. Open the completed meeting for transcript search, summary, decisions, action items, follow-up draft, and exports.

Audio files are converted and split into chunks with FFmpeg when needed, then sent to Groq for transcription. The transcript is sent to Groq for meeting notes. Groq says inference data is not retained by default, though it may retain customer data for up to 30 days unless Zero Data Retention is enabled in the console. Review [Groq data controls](https://console.groq.com/docs/your-data) before processing sensitive recordings. MeetMind does not identify real people by voice. The analysis prompt asks the model to use only information present in the transcript. Review generated content before sharing it.

If provider keys are missing, the UI explains why processing is unavailable and offers **Explore a sample meeting**. This sample is fictional and is not transcribed or sent to a provider.

## Record Google Meet or Zoom from Chrome

MeetMind includes an unpacked Chrome extension for Google Meet and Zoom web meetings. It records the meeting tab audio and your microphone; it does not capture video. After you stop, the extension uploads the audio to your account and queues transcription and notes.

1. Start the Docker stack and open `http://localhost:5174` at least once. The backend should be available at `http://localhost:8081`.
2. In Chrome, open `chrome://extensions`, turn on **Developer mode**, select **Load unpacked**, and choose this repository's `extension` folder.
3. Pin **MeetMind Meeting Recorder** from Chrome's Extensions menu.
4. Open the extension, sign in with your MeetMind account, and leave the API address as `http://localhost:8081/api` for the Docker setup. If you run the backend locally, use `http://localhost:8080/api`.
5. Open a Google Meet or Zoom meeting in Chrome. Click the pinned extension icon and select **Start recording**. Allow microphone access when Chrome asks. A floating MeetMind control appears on the meeting page.
6. Click **Stop and save recording** in the floating control or extension popup. MeetMind uploads the audio and starts processing; open the web app to see its status and notes.

The floating button is only injected into Google Meet and Zoom browser pages. It cannot record the installed Zoom desktop app. The extension keeps the recording in memory until you stop it and upload it; use the supported meeting consent and recording rules for your participants.

## API overview

Authenticated routes use `Authorization: Bearer <token>`.

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/signup` | Create an account |
| `POST` | `/api/auth/login` | Sign in |
| `GET` | `/api/auth/me` | Get the current profile |
| `GET` | `/api/dashboard` | Workspace totals and recent meetings |
| `GET` | `/api/meetings` | List the signed-in user's meetings |
| `GET` | `/api/meetings/capabilities` | Check provider configuration |
| `POST` | `/api/meetings` | Upload multipart field `file` |
| `GET` | `/api/meetings/{id}` | Fetch meeting details |
| `POST` | `/api/meetings/{id}/process` | Queue transcription and analysis |
| `PATCH` | `/api/meetings/{id}/title` | Rename a meeting |
| `PATCH` | `/api/meetings/{id}/actions/{actionId}` | Update an action item |
| `POST` | `/api/meetings/{id}/actions` | Add an action item |
| `DELETE` | `/api/meetings/{id}/actions/{actionId}` | Delete an action item |
| `PUT` | `/api/meetings/{id}/followup-email` | Save the email draft |
| `GET` | `/api/meetings/{id}/export.txt` | Download a text export |
| `GET` | `/api/meetings/{id}/export.pdf` | Download a PDF export |
| `DELETE` | `/api/meetings/{id}` | Delete a meeting and its audio |
| `POST` | `/api/demo/meeting` | Add one fictional sample to the user's workspace |
| `GET` | `/api/settings` | Read profile and theme |
| `PUT` | `/api/settings/profile` | Update name and email |
| `PATCH` | `/api/settings/theme` | Update theme |
| `PUT` | `/api/settings/password` | Change password |

Example signup and current-user calls:

```sh
curl -i -X POST http://localhost:8080/api/auth/signup \
  -H 'Content-Type: application/json' \
  -d '{"fullName":"Avery Example","email":"avery@example.com","password":"a-long-password"}'

curl http://localhost:8080/api/auth/me \
  -H 'Authorization: Bearer YOUR_TOKEN'
```

## Environment settings

See `.env.example` for the full list. Key options:

- `GROQ_API_KEY`
- `GROQ_TRANSCRIBE_MODEL` (defaults to `whisper-large-v3-turbo`)
- `GROQ_ANALYSIS_MODEL` (defaults to `openai/gpt-oss-20b`)
- `MEETMIND_DEMO_MODE=true` enables the fictional sample meeting route.
- `MAX_UPLOAD_MB`, `CHUNK_SECONDS`, `FFMPEG_PATH`, and `STORAGE_DIR` control upload and audio handling.
- `JWT_SECRET` must be a private random string (at least 32 characters); rotate the sample value before use beyond a local demo.

The application does not send recordings to AI providers until **Process** is selected. Deleting a meeting removes its uploaded audio. Keep `.env`, uploaded recordings, and database volumes private.

## Current limits

- Transcript timestamps and speaker labels depend on what the selected transcription model returns.
- The app creates an editable follow-up email draft; it does not send email.
- Audio/video meeting capture, calendar integrations, and cloud deployment are not included in this local MVP.
- Provider calls and database persistence need to be exercised in your environment with valid API keys and a running MySQL service.
