# LocalAI Studio

LocalAI Studio is a local-first AI workspace for running, managing, and using Ollama models through a polished desktop-style web interface. It combines model management, streaming chat, OCR/document tools, AI analysis, prompt and code workspaces, system telemetry, and conversation storage in one application.

![LocalAI Studio dashboard](./assets/dashboard.png)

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

Enable **Always-on Jarvis** under Settings to use the “Hey Jarvis” wake phrase across the app. Listening pauses when the app tab is hidden and resumes when it is visible; a browser may still restrict microphone recognition. The floating Jarvis control starts a manual voice request when wake-word mode is off. During speech, Jarvis keeps one recognition session available for “stop” or a new spoken request, filters likely speech-synthesis echo, and returns to listening after it speaks.

### Document and image tools

- OCR Scanner for PDF, PNG, JPG, and JPEG files;
- AI Analyzer for screenshots, PDFs, text, CSV and JSON;
- document previews, file queues, extracted text, and instruction presets;
- Document Intelligence vault for uploads, search, preview, OCR text, and local AI actions;
- Windows Storage Explorer with quick access to Desktop, Downloads, Documents, Pictures, Music, and Videos; read-only browsing, media previews, and downloads across accessible drives;
- local extraction/caching with Tesseract and `pdf-parse`.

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

Open:

- Frontend: `http://localhost:5173`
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
http://192.168.1.20:5173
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
