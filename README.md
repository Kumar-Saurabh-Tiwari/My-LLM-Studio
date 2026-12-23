# LocalAI Studio

LocalAI Studio is a modular Express + React workspace for Ollama.

## Prerequisites

- Node.js 20+
- Ollama with `qwen3.5:4b`
- Docker Desktop for optional MongoDB and ChromaDB

## Run

```powershell
npm install
Copy-Item backend/.env.example backend/.env
npm run dev
```

Open `http://localhost:5173`. Ollama must be available at `http://localhost:11434`.

To run MongoDB and ChromaDB:

```powershell
docker compose up -d
```

MongoDB is optional: when unavailable the backend clearly reports `memory-fallback` and keeps conversations in process memory.

## Current capabilities

- Live Ollama dashboard and model inventory
- Ollama model pull/delete
- Streaming chat
- OCR for PDF and common image formats
- Local-model text, code and document analysis
- Integration documentation
