# Share Text

Share Text is a room-based collaborative text editor with a Next.js frontend and a FastAPI backend that uses CRDTs for real-time syncing.

## Demo

Live demo: [https://sharetxt.chaosq3q.win/](https://sharetxt.chaosq3q.win/)

## Stack

- Frontend: Next.js, React, TypeScript, CodeMirror
- Backend: FastAPI, SQLModel, pycrdt, WebSockets
- Storage: SQLite by default

## What It Does

- Create private rooms with a room code and passcode
- Join a room with a nickname and session token
- Edit shared text collaboratively in real time
- Inspect and manage rooms with admin endpoints

## Local Development

### Option 1: Start both services with the helper script

On Windows, run [start-share-text.bat](start-share-text.bat) from the repo root.

This starts:

- frontend at `http://localhost:3000`
- backend at `http://localhost:8000`

### Option 2: Start services manually

1. Install backend dependencies
   - `cd backend`
   - `..\.venv\Scripts\python -m pip install -e .[dev]`
2. Start the backend
   - `..\.venv\Scripts\python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000`
3. Install frontend dependencies
   - `cd frontend`
   - `npm install`
4. Start the frontend
   - `npm run dev`

You can also run both services with Docker:

- `docker compose up --build`

## Environment Variables

### Backend

See [backend/.env.example](backend/.env.example).

Important values:

- `FRONTEND_ORIGIN`: allowed browser origins for the frontend
- `PUBLIC_BACKEND_URL`: the public URL clients use to reach the backend
- `JWT_SECRET`: secret used to sign session tokens
- `ROOM_CREATE_KEY`: key required to create rooms
- `ADMIN_KEY`: key for admin endpoints

### Frontend

See:

- [frontend/.env.example](frontend/.env.example)
- [frontend/.env.local.example](frontend/.env.local.example)

Important values:

- `NEXT_PUBLIC_API_BASE_URL`: backend base URL used by the frontend
- `NEXT_ALLOWED_DEV_ORIGINS`: optional extra LAN IPs for local device testing

## Common Commands

- `npm run dev` from the repo root: start the frontend
- `npm run dev:backend`: start the backend
- `npm run lint`: run frontend linting
- `npm run test:backend`: run backend tests
- `npm run build`: build the frontend

## Notes

- Do not commit real `.env` files or production secrets. QAQ
- This repo does not include a production deployment workflow by default.
- If you deploy it yourself, make sure the frontend and backend URLs match your environment.
