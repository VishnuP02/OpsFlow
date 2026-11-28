# OpsFlow

A workflow-request tracker for small teams, built as a full-stack app with real authentication, role-based access, and an audit trail. Operators file and track their own requests; admins see everything and manage users.

![Dashboard](./Screenshots/dashboard.png)

## Features

- **Auth**: email/password sign-up and login, bcrypt-hashed passwords, JWT sessions (30 min, refreshable)
- **Roles**: `operator` (own requests only) and `admin` (all requests, user management, audit log)
- **Account lockout**: 5 failed logins lock the account for a few minutes, enforced server-side, with a countdown in the UI
- **Idle timeout**: warning modal 60 s before sign-out after 10 min of inactivity
- **Admin panel**: change roles, disable/enable or unlock accounts, browse the audit log
- **Requests**: create, filter, search, update status, delete, export CSV, dashboard charts
- **Internal gRPC metrics service** (port 50051) with a Java client in `analytics/`
- **Ops**: single Docker image, Docker Compose, GitHub Actions CI, Helm chart

| Login | Admin panel |
|---|---|
| ![Login](./Screenshots/login.png) | ![Admin](./Screenshots/admin-panel.png) |

## Architecture

```
React 19 + Vite  ──/api──▶  Express 5  ──▶  PostgreSQL
 (served by Express          │  helmet, JWT auth middleware
  in the Docker image)       └─ gRPC metrics server ──▶ Java client (analytics/)
```

## Security design

- Passwords hashed with bcrypt; login timing is equalized for unknown emails so accounts cannot be enumerated
- The auth middleware re-loads the user from the database on every request, so disabling an account or changing a role takes effect immediately even for tokens already issued
- Registration always creates an `operator`; the first admin is created from the command line (`npm run create-admin`)
- Admins cannot disable or demote themselves
- Operators receive `404` for other users' requests, not `403`
- Security events (login success/failure, lockout, role/status changes) are written to an `audit_log` table
- `helmet` sets security headers including a CSP

**Known trade-offs**: the JWT is stored in `sessionStorage` (readable by script if an XSS bug exists; httpOnly cookies plus CSRF protection would be stronger). The gRPC port has no authentication and should stay on an internal network. TLS is expected to be terminated by the host or ingress.

## Run it

### Docker Compose

```bash
cp .env.example .env        # set POSTGRES_PASSWORD and JWT_SECRET
docker compose up --build
# create the first admin
docker compose exec -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='a long password' app npm run create-admin
```

Open http://localhost:5001. Tables are created automatically at startup.

### Local development

```bash
# server (needs a running Postgres and the variables from .env.example)
cd server && npm install && npm run dev
# client, in another terminal (proxies /api to localhost:5001)
cd client && npm install && npm run dev
```

## Tests

```bash
cd server && npm test      # 58 Jest/supertest tests, database mocked
cd client && npm run lint
```

CI (`.github/workflows/ci.yml`) runs lint, tests, a health check against a real Postgres, the Docker build, the Java client build, and `helm lint`.

## Kubernetes

```bash
helm install opsflow helm/opsflow \
  --set server.env.jwtSecret=$(openssl rand -hex 32) \
  --set postgres.password=<password>
```

## Configuration

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `JWT_SECRET` | required; signs tokens |
| `PORT`, `GRPC_PORT` | defaults 5001, 50051 |
| `PGSSL=true` | TLS to managed Postgres |
| `LOCKOUT_MINUTES` | lock duration, default 2 |
| `CORS_ORIGIN` | only if client is on another origin |
| `VITE_IDLE_TIMEOUT_MS` | client idle limit, default 10 min |

## License

MIT
