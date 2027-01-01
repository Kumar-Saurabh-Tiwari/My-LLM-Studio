# LocalAI Studio

LocalAI Studio is a local-first AI workspace for running, managing, and using Ollama models through a polished desktop-style web interface. It combines model management, streaming chat, OCR/document tools, AI analysis, prompt and code workspaces, system telemetry, and conversation storage in one application.

![LocalAI Studio dashboard](./assets/dashboard.png)

## Application architecture

```mermaid
flowchart LR
  Browser["React 19 web client\nHTTPS / Vite"]
  Backend["Express API\nAES-256-GCM auth"]
  Redis["Redis 7\nCache + concurrency guards"]
  Mongo["MongoDB 7\nUser-scoped records"]
  Ollama["Ollama\nLocal chat + vision models"]
  OCR["Tesseract + pdf-parse\nLocal OCR"]
  Files["data/records\nSaved uploads"]

  Browser -->|"Authenticated API requests"| Backend
  Browser -->|"SpeechSynthesis + Web Speech"| Browser
  Backend -->|"Chat / model requests"| Ollama
  Backend -->|"OCR / extraction"| OCR
  Backend -->|"Cache reads + semaphores"| Redis
  Backend -->|"Searchable records"| Mongo
  Backend -->|"Upload metadata + previews"| Files
  Redis -. "Cache miss / reconnect fallback" .-> Backend
```

### Feature design

```mermaid
mindmap
  root((LocalAI Studio))
    Dashboard
      CPU
      RAM
      GPU
      Disk
      Network
      Ollama usage
    AI workspaces
      AI Chat
      Jarvis voice
      AI Analyzer
      OCR Scanner
      Document Intelligence
      Code Assistant
    Persistence
      MongoDB records
      Saved uploads
      Conversation history
      Markdown export
      JSON export
    Performance
      Redis exact cache
      SHA-256 file deduplication
      Queue semaphores
      Streaming NDJSON
      Parallel text and speech
    Storage
      Windows quick access
      Read-only preview
      Downloads
      Records drawer
```

### Jarvis streaming design

```mermaid
sequenceDiagram
  actor User
  participant Browser
  participant Express
  participant Ollama
  participant Speech as Browser SpeechSynthesis

  User->>Browser: Speak or type a request
  Browser->>Express: Stream /api/chat
  Express->>Ollama: Ollama NDJSON stream
  loop Each generated chunk
    Ollama-->>Express: Generated token group
    Express-->>Browser: NDJSON chunk
    Browser->>Browser: Append visible text
    Browser->>Browser: Build speech chunk
    Browser->>Speech: Speak available sentence/chunk
  end
  Speech-->>Browser: Utterance ended
  Browser->>Browser: Continue queued speech chunks
```

## What the project is for

LocalAI Studio is designed for users who want to experiment with and operate local LLMs without sending ordinary prompts to a hosted third-party service. It is useful for:

- private local chat and document analysis;
- comparing installed Ollama models;
- extracting text from PDFs and images;
- reviewing code, documents, screenshots, and structured files;
- monitoring CPU, memory, GPU, disk, network, and Ollama activity;
- creating prompts and reusable AI workflows;
- maintaining conversations locally or in MongoDB when configured.

The app is not a hosted SaaS or a replacement for Ollama; it is a management and workspace UI that communicates with a local Ollama server.

## Main features

### Dashboard

- live CPU, RAM, GPU, disk, network, and Ollama telemetry;
- active model, request, success-rate, and runtime inventory summaries;
- 5-second refresh with cached dashboard rendering and in-place updates;
- installed/running model overview and recent conversations.

### AI Chat

- streaming responses from Ollama;
- saved conversation history;
- new-chat and delete actions;
- editable user and assistant messages;
- copy, reset, and stop-response controls;
- model selection and responsive full-height layout;
- browser voice typing and hands-free Jarvis conversations with spoken local-model replies;
- optional DuckDuckGo instant-answer lookup with a direct search link when no summary is available.

Voice recognition uses the browser's Web Speech service and may send audio to that provider. Spoken replies start while Ollama is still generating text. Jarvis uses an installed browser voice, preferring a male-sounding voice when one is available; it does not imitate a specific actor or character. Web search is opt-in; enabling it sends each prompt to DuckDuckGo. Instant answers may be incomplete, and a direct, clickable search link is shown when none are found.

Enable **Always-on Jarvis** under Settings to use the “Hey Jarvis” wake phrase across the app. Listening pauses when the app tab is hidden and resumes when it is visible; a browser may still restrict microphone recognition. Settings also lets you hide or show the floating Talk button. During speech, Jarvis keeps one recognition session available for “stop” or a new spoken request, filters likely speech-synthesis echo, and returns to listening after it speaks.

Jarvis and chat voice conversation now process visible text and speech concurrently. Ollama streams NDJSON token groups through Express, the chat UI appends text immediately, and the voice queue starts SpeechSynthesis as soon as a sentence or a safe long-fragment boundary is available—about 96 characters or 12 words instead of waiting for the complete answer. Short final fragments are spoken when Ollama ends the stream. The remaining chunks continue speaking as they arrive, while the browser filters echo and supports interruption.

### Document and image tools

- OCR Scanner for PDF, PNG, JPG, and JPEG files;
- AI Analyzer for screenshots, PDFs, text, CSV and JSON;
- document previews, file queues, extracted text, and instruction presets;
- Document Intelligence vault for uploads, search, preview, OCR text, and local AI actions;
- Windows Storage Explorer with quick access to Desktop, Downloads, Documents, Pictures, Music, and Videos; read-only browsing, media previews, and downloads across accessible drives;
- local extraction/caching with Tesseract and `pdf-parse`.

AI Analyzer uploads are preprocessed in the browser before transmission: images larger than 4 MB are resized to a maximum dimension of 1600 pixels and compressed to JPEG at quality 82 when possible. This lowers upload and memory cost while preserving the document/screenshot details needed for OCR and vision analysis.

#### AI Analyzer workflow

1. Upload an image or document, choose an instruction or preset, optionally add context, and start the local analysis.

![Starting an AI Analyzer run](./assets/analyzer-1.png)

2. Review the generated analysis in the result section below the workspace.

![AI Analyzer result](./assets/analyzer-2.png)

### Model and developer workspaces

- Model Manager for installed models, pull/delete operations, running-model status and settings;
- Code Assistant;
- AI Tools;
- Prompt Generator;
- AI Agents;
- Settings and hardware/model guidance;
- Help and documentation.

### Themes

- dark space-black theme;
- light Refined Studio theme with neutral surfaces and indigo accents;
- persisted theme preference via local storage.

## Technology stack

| Area | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, React Router, Recharts, Lucide |
| Backend | Node.js, Express 5 |
| Local model runtime | Ollama |
| OCR and parsing | Tesseract.js, pdf-parse |
| Optional persistence | MongoDB/Mongoose |
| Telemetry | systeminformation |
| Monorepo/workspaces | npm workspaces with concurrently |

## Unified saved records and history

LocalAI Studio stores completed and processing work from the AI Analyzer, OCR Scanner, Document Intelligence, AI Chat, and Code Assistant in one user-scoped records database.

Every record contains:

- `userId` and `workspaceTool` (`analyzer`, `ocr`, `document`, `chat`, or `code`)
- an editable `title`, `instruction`, `prompt`, `preset`, and `additionalContext`
- saved file metadata: original name, MIME type, byte size, storage path, thumbnail URL, and SHA-256 digest
- `modelUsed`, `latencyMs`, and token usage when Ollama provides it
- OCR `extractedText`, Markdown/JSON `aiOutput`, tags, status, cache state, `createdAt`, and `updatedAt`

Saved records are available in the **Saved Records** drawer in AI Analyzer and OCR Scanner, and in Storage Explorer. The drawer supports keyword and date filters, tool filters, reloading/re-running work, copy, Markdown export, JSON export, and deletion. Uploaded files are stored locally under `data/records` and are served only to the authenticated owner.

### Record database schema

The MongoDB `ToolRecord` model is user-scoped and indexed by:

- `userId`
- `workspaceTool + createdAt`
- full-text title, instruction, prompt, extracted text, and tags

When MongoDB is unavailable, the backend uses an isolated in-memory fallback so record operations continue for the active process.

### Record API routes

All record routes require authentication and use the existing AES-256-GCM API envelope:

| Route | Purpose |
|---|---|
| `GET /api/records` | Search/filter records by tool, date, or keyword |
| `GET /api/records/:id` | Re-open one record |
| `PATCH /api/records/:id` | Edit title and tags |
| `DELETE /api/records/:id` | Delete a record and its saved files |
| `GET /api/records/file/:name` | Return an owner-scoped saved file preview |
| `POST /api/analyze-files` | Run and persist AI Analyzer work |
| `POST /api/ocr` | Run and persist OCR Scanner work |
| `POST /api/analyze` | Run and persist analyzer, document, or code work |
| `POST /api/chat` | Run and persist chat or code conversation output |

## Redis caching and queue control

Redis is an optional accelerator. If it cannot connect, LocalAI Studio automatically falls back to a bounded in-process cache and continues normally.

Start Redis locally with Docker:

```powershell
docker compose up -d redis
```

Or set `REDIS_URL=redis://host:6379` in `backend/.env`. The default is `redis://127.0.0.1:6379`.

### Redis runtime status

The Redis container is configured as `redis:7-alpine`, stores persistent data in the `redis_data` Docker volume, and listens on port `6379`.

Verify Redis from PowerShell:

```powershell
docker compose ps redis
docker exec my-llm-redis-1 redis-cli ping
docker exec my-llm-redis-1 redis-cli dbsize
docker exec my-llm-redis-1 redis-cli info server
```

Expected status:

```text
Container my-llm-redis-1 ... Running
PONG
redis_version 7.x
tcp_port 6379
```

Backend status is available at `GET /api/health`; the JSON health response includes `"redis":"ready"` when Redis is connected. If Redis is offline, this value becomes `"disabled"` or falls back to the in-process cache implementation during reconnect attempts.

### How Redis affects AI processing

Redis does not replace Ollama or generate model answers. It sits between repeated requests and Ollama to reduce duplicate work:

1. The backend receives an AI Analyzer or OCR request.
2. It creates a SHA-256 digest containing the authenticated user, tool, model, preset/instruction, context, and file hashes.
3. Redis is queried for `record_cache:<digest>`.
4. On a cache hit, the previously generated result is returned immediately and marked `Cached`.
5. On a cache miss, the backend acquires a short-lived user/tool semaphore, runs OCR or sends the request to Ollama, stores the result with TTL, persists the record in MongoDB, and releases the semaphore.

This improves repeat behavior in several ways:

- **Latency:** A repeat image/document run can skip Ollama inference and Tesseract/OCR work entirely. Responses return from memory instead of waiting for model generation.
- **RAM pressure:** Duplicate work is eliminated, and simultaneous image/OCR jobs are serialized per user/tool rather than all starting at once.
- **Ollama stability:** The queue guard prevents a burst of desktop/mobile requests from overlapping the same expensive local-model work.
- **Consistency:** The exact cached response is tied to its model, instruction, additional context, and uploaded file hashes.
- **Storage:** Records remain durable in MongoDB after a cache hit or fresh run.

Redis cache hits do not improve a brand-new prompt or a unique document. They also do not change the quality of the first answer: Ollama or Tesseract determines that answer before Redis stores it. Cache hits can improve speed for exact repeats, while a new model, different instruction/context, or changed file produces a fresh cache key and a fresh AI run.

Check **Force re-run** in AI Analyzer or OCR Scanner to intentionally bypass Redis and the local cache. This is useful when testing a changed model, refreshing a chart, or requesting a new result.

### Cache hit versus fresh run

| Behavior | First run / cache miss | Repeat exact run / cache hit |
|---|---|---|
| Tesseract/OCR | Extracted locally | Skipped |
| Ollama vision/text inference | Runs once | Skipped |
| Response source | Fresh model output | Redis exact-result cache |
| UI badge | No cache badge | `Cached` |
| Persistent record | Saved automatically | Reopened or reused, not duplicated as an inference |
| RAM/Ollama concurrency | Queue/semaphore reserved | No queue reservation needed |

The implementation also keeps a bounded in-process fallback cache of up to 200 entries if Redis is unavailable. This fallback is process-local and is lost when the backend restarts; Redis provides shared, persistent acceleration across backend restarts and clients.

### Redis key strategy

| Key | TTL / behavior |
|---|---|
| `record_cache:<sha256>` | Exact AI/ OCR result cache; 24 hours for OCR and 7 days for AI |
| `ai_queue:analyzer:<userId>` | Short-lived analyzer semaphore; normally released immediately |
| `ai_queue:ocr:<userId>` | Short-lived OCR semaphore; normally released immediately |

The exact cache digest is derived from the authenticated user ID, tool, model, instruction/preset, context, and every uploaded file SHA-256 hash. A repeat run returns the saved AI result with a **Cached** badge. Check **Force re-run** in AI Analyzer or OCR Scanner to bypass the cache and calculate a fresh response.

Redis can also cache profiles, recent conversation lists, active model metadata, and other short-lived data; cache writes invalidate the related user/model keys. The upload queue is bounded per tool and user so concurrent desktop/mobile requests do not start unbounded OCR or vision work.

## Repository layout

```text
LocalAI Studio/
├── assets/
│   ├── analyzer-1.png
│   ├── analyzer-2.png
│   └── dashboard.png
├── backend/
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/
│   │   ├── models/
│   │   └── services/
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── styles.css
│   │   └── main.tsx
│   └── package.json
├── docker-compose.yml
├── package.json
└── README.md
```

## Requirements

- Windows, macOS, or Linux
- Node.js 20 or newer
- npm
- Ollama installed and running
- A compatible Ollama model; the default project model is `qwen3.5:4b`
- Optional: Docker Desktop for MongoDB

Hardware needs depend on the selected model. Larger models require more RAM/VRAM and are slower on CPU-only systems.

## Quick start

From the repository root:

```powershell
npm install
Copy-Item backend/.env.example backend/.env
npm run dev
```

Optional Redis acceleration:

```powershell
docker compose up -d redis
```

Open:

- Frontend: `https://localhost:5173`
- Backend API: `http://localhost:3001`
- Ollama: `http://localhost:11434`

If a backend environment file is not already present, create `backend/.env` from `backend/.env.example`.

## Ollama setup

Install Ollama separately, then verify it:

```powershell
ollama serve
ollama pull qwen3.5:4b
ollama list
```

To use a different model, set `DEFAULT_MODEL` in `backend/.env` or select an installed model in the UI.

## Run on your local network (desktop and mobile)

The standard Windows development command performs the LAN setup automatically:

```powershell
npm install
npm run dev
```

The launcher detects the active LAN IPv4 address, ensures the Windows Firewall rules for ports 5173, 3001, and 11434, starts Ollama with `OLLAMA_HOST=0.0.0.0:11434`, and starts the frontend/backend listeners on all interfaces. If Windows requests administrator approval for firewall setup, approve it once. The launcher prints the mobile URL in the terminal, for example:

```text
https://192.168.1.20:5173
```

Open that URL on another computer or phone on the same Wi-Fi/network. The frontend proxies `/api` to the backend on the host PC, so mobile clients do not need to enter port 3001. Keep devices on the same network and disable router/client isolation if enabled.

Storage Explorer can browse and download files accessible to the Windows account running the app. Anyone who can reach the app on the network can use this feature, so use only a trusted private network and never port-forward the app to the public internet. The browser does not modify or delete files.

If firewall setup is cancelled or cannot be elevated, add the three rules manually from an Administrator PowerShell. You can find the address manually with `ipconfig`; the launcher normally prints it automatically.

## Environment variables

Root/backend environment examples:

```dotenv
PORT=3001
HOST=0.0.0.0
OLLAMA_URL=http://localhost:11434
DEFAULT_MODEL=qwen3.5:4b
MONGODB_URI=mongodb://127.0.0.1:27017/localai-studio
CHROMA_URL=http://localhost:8000
```

| Variable | Purpose | Default |
|---|---|---|
| `PORT` | Backend/API port | `3001` |
| `HOST` | Backend bind address | `0.0.0.0` |
| `OLLAMA_URL` | Ollama HTTP base URL | `http://localhost:11434` |
| `DEFAULT_MODEL` | Initial/fallback model | `qwen3.5:4b` |
| `MONGODB_URI` | Optional MongoDB connection | local Docker URI |
| `CHROMA_URL` | Optional Chroma service URL | `http://localhost:8000` |

The application can run without MongoDB. If MongoDB is unavailable, backend conversations use an in-process memory fallback.

## Optional Docker services

MongoDB and ChromaDB can be started with Docker Compose:

```powershell
docker compose up -d
docker compose ps
```

Stop them with:

```powershell
docker compose down
```

MongoDB is optional for normal local chat fallback. ChromaDB integration/configuration may require additional application setup depending on the enabled features.

## Available commands

From the repository root:

| Command | Purpose |
|---|---|
| `npm run dev` | Run backend and frontend together |
| `npm run build` | Build the frontend |
| `npm run start` | Start the backend |

Workspace-specific commands:

```powershell
npm run dev -w backend
npm run dev -w frontend
npm run build -w frontend
```

## API overview

The backend exposes routes under `/api`, including:

- `GET /api/health`
- `GET /api/dashboard`
- `GET /api/settings`
- `GET /api/models`
- `POST /api/chat`
- `POST /api/analyze`
- `POST /api/analyze-files`
- `POST /api/ocr`
- `/api/conversations` CRUD routes
- document vault routes under `/api/documents`

API details may evolve as features are added; the Express routes in `backend/src/app.js` are the source of truth.

## Privacy and data handling

- Chat and analysis requests are sent to the configured Ollama server.
- OCR and document text extraction can run locally in the backend.
- Dashboard and telemetry cache may be stored in browser local storage.
- Uploaded document vault files are stored by the backend in its configured local data directory.
- MongoDB is optional; memory fallback conversations are process-local and may be lost when the backend restarts.
- This app should not be treated as an encrypted document vault or compliance system unless storage, backup, access, and encryption requirements are explicitly implemented and reviewed.

## Dashboard preview

The repository includes a dashboard preview at [`assets/dashboard.png`](./assets/dashboard.png).

## Troubleshooting

### Ollama is offline

- Confirm Ollama is running: `ollama serve`
- Confirm the URL in `backend/.env`
- Open `http://localhost:11434/api/tags`
- Check Windows firewall or a remote Ollama host configuration

### Dashboard loads with stale or missing values

- Wait for the first successful backend poll.
- Confirm the backend is reachable at `http://localhost:3001/api/dashboard`.
- Clear `localai-dashboard-cache` in browser local storage if cached data is invalid.
- Telemetry availability can differ by operating system, permissions, GPU, and drivers.

### Model is missing

```powershell
ollama pull qwen3.5:4b
ollama list
```

Then refresh the backend/UI model settings.

### MongoDB connection failure

This is generally non-fatal. The backend may report `memory-fallback` and continue with process-local conversations. Verify the Docker container, URI, and port if persistent MongoDB storage is required.

### Frontend build fails

```powershell
npm install
npm run build -w frontend
```

Confirm Node.js 20+ and that dependencies are installed from the repository root.

## Development notes

- Frontend theme preferences are persisted in `localStorage`.
- Dashboard data is cached locally so the interface can render immediately and refresh silently.
- OCR/image analysis currently depends on extracted text and may be limited for handwritten, low-resolution, distorted, or layout-heavy images.
- Some stock/financial analysis features should be treated as observational/local OCR analysis unless live-market integrations are explicitly implemented.

## Security

This is primarily a local development/studio application. Before exposing it on a LAN or the internet:

- add authentication and authorization;
- restrict CORS and API/network access;
- protect upload limits and stored files;
- validate and sanitize uploaded content;
- add TLS/proxy controls;
- review logging and secrets;
- separate tenant/user data;
- avoid storing sensitive documents without an appropriate threat model.

## License

Add a license file and license statement if this project will be distributed or used by others.
