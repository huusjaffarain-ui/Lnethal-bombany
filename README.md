# DEAD QUOTA

Touch-first Three.js survival horror for mobile Safari, with a dedicated Socket.IO co-op service. The frontend is a Vite static site; the realtime server is a separate Node.js process.

## Local development

```bash
npm ci
npm run server
```

In another terminal:

```bash
npm run dev
```

Open `http://localhost:5173`. The co-op server listens on `http://localhost:3001`; its health endpoint is `/health`. Copy `.env.example` to `.env` only if you want to override local defaults.

For iPad play from Codespaces, forward both ports `5173` and `3001`. Set port `3001` to **Public**, put its forwarded HTTPS URL in `VITE_SERVER_URL` in `.env`, restart Vite so it rebuilds the client environment, then open the forwarded HTTPS URL for port `5173` in Safari. Production and forwarded HTTPS pages must use HTTPS server URLs so Socket.IO connects over WSS.

## Controls and play

- Rotate the device to landscape.
- Left D-pad moves; drag the right half of the screen to look.
- Hold sprint/crouch, tap jump, and use the right-side controls for interact, flashlight, drop, medical kit/revive, and inventory.
- Controls use Pointer Events and support independent simultaneous touches.
- Solo: tap **SOLO**, move to the mission terminal, choose a planet, collect scrap with **USE**, return to the marked exit, then sell cargo at the ship's sell terminal.
- Co-op: tap **MULTIPLAYER**, create a private lobby or enter a five-character code. Share the code, ready up, and have the host choose a map and launch. Up to four players share scrap claims and quota; the host simulates monsters and broadcasts their state.

The five seeded facility layouts are connected and collision-bounded. Item pickup/drop, quota scoring, exit extraction, and lobby membership are validated by the realtime server; movement is speed-limited by the server. Player reconnects have a 20-second resume window.

## Tests and production build

```bash
npm test
npm run build
```

Tests cover all five map connectivity, seeded scrap placement, movement/collision, lobby creation/joining, readiness, mission launch, shared scrap claims, and extraction. Automated WebGL/browser and physical iPad testing have not been performed in this environment.

## Deploy the co-op server to Render

1. Push this repository to GitHub.
2. In Render, choose **New → Blueprint**, select the repository, and approve creation of the `dead-quota-realtime` web service from `render.yaml`.
3. Wait for the service to become healthy. Copy its HTTPS URL, such as `https://dead-quota-realtime.onrender.com`. `render.yaml` configures the health check at `/health`.
4. In the Render service's **Environment** settings, set `CLIENT_ORIGIN` to the exact Vercel origin, for example `https://dead-quota.vercel.app` (no trailing slash). For additional Vercel preview origins, use a comma-separated list of exact origins. Save and redeploy.

Render terminates TLS; the frontend uses `https://` Socket.IO, which upgrades to secure `wss://`. Do not put this service inside a Vercel Function.

## Deploy the frontend to Vercel

1. In Vercel, choose **Add New → Project**, import the same GitHub repository, and keep the repository root as the project root. `vercel.json` configures Vite's `npm run build`, `dist` output, and SPA fallback.
2. Add the Vercel project environment variable `VITE_SERVER_URL` with the Render HTTPS URL (for example `https://dead-quota-realtime.onrender.com`). This is a public service URL, not a secret.
3. Deploy or redeploy the frontend. Then set that deployment's exact origin in Render's `CLIENT_ORIGIN` and redeploy Render.
4. Open the Vercel HTTPS URL in Safari on the iPad. Use the **Ports** or service dashboards to check that the frontend and Render `/health` endpoint are available.

No private credentials belong in `VITE_*` variables. `CLIENT_ORIGIN` is backend-only configuration. This workspace cannot publish to Vercel/Render without authorization to the user's hosting accounts; the steps above are the required authorization actions.
