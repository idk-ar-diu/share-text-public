# Share Text Frontend

Next.js frontend for the Share Text collaborative editor.

## Development

```bash
npm install
npm run dev
```

The app runs on `http://localhost:3000`.

## Environment

Copy `.env.example` or `.env.local.example` and set:

- `NEXT_PUBLIC_API_BASE_URL` for the backend URL
- `NEXT_ALLOWED_DEV_ORIGINS` if you want to test from other devices on your LAN

## Build

```bash
npm run build
```

Make sure the backend URL is configured correctly before building for any non-local environment.
