# Deployment Notes

This repo does not ship with a default production deployment.

## Recommended Approach

Deploy the frontend and backend separately:

- Frontend: any Next.js-compatible host or static export workflow that fits your setup
- Backend: any Python host that supports FastAPI and WebSockets

## Required Configuration

Before deploying, make sure these values are set for your own environment:

### Backend

- `FRONTEND_ORIGIN`
- `PUBLIC_BACKEND_URL`
- `JWT_SECRET`
- `ROOM_CREATE_KEY`
- `ADMIN_KEY`

### Frontend

- `NEXT_PUBLIC_API_BASE_URL`

## Validation Checklist

Before releasing a deployment:

- Run `npm run lint`
- Run `npm run build`
- Run `npm run test:backend`
- Confirm the frontend can reach `/api/health`
- Confirm room creation, room join, and live collaboration all work

## Security Notes

- Do not commit real `.env` files or production secrets. QAQ
- Use a strong `JWT_SECRET` in non-local environments.
- Rotate `ROOM_CREATE_KEY` and `ADMIN_KEY` if they are ever exposed.

## Troubleshooting

### Frontend shows backend offline

- Check that the backend is running
- Check that `NEXT_PUBLIC_API_BASE_URL` points to the correct backend
- Check that the backend allows your frontend origin

### Browser shows CORS errors

- Verify `FRONTEND_ORIGIN`
- Verify `PUBLIC_BACKEND_URL`
- Restart the backend after changing environment variables
