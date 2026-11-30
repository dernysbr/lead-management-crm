# Lead Management CRM

A small web application for tracking sales inquiries, from first contact to qualification. A visitor can submit an inquiry in the demo interface, and an operator can assign an owner and update its status. Built as a portfolio project inspired by the intake workflow at KIRABIT.

## Run the demo

Requires Docker with the Compose plugin.

```bash
docker compose up --build -d
```

Open **http://localhost:8080**. Create an inquiry using an address such as `alex@example.com`, expand it in the pipeline, assign an owner, and change its status to **Qualified**. Refresh the page to check that the changes persisted.

```bash
python3 scripts/smoke.py     # optional: run the end-to-end API checks
docker compose down         # stop services and keep demo data
```

The application binds to loopback and uses demo database credentials. It has no authentication or role separation. Run it locally with fictitious contacts.

## Architecture

| Layer | Implementation |
| --- | --- |
| Web | React 19, TypeScript and Vite on Node.js 24 |
| API | ASP.NET Core Minimal APIs on .NET 10 LTS |
| Storage | PostgreSQL 18 and Npgsql |
| Local environment | Docker Compose with Nginx serving the web app and proxying /api |
| Verification | GitHub Actions runs a smoke test against the Compose stack |

### Where to make changes

- `web/src/main.tsx` contains the capture form, pipeline filters and lead editor.
- `api/Program.cs` contains request validation, endpoints and parameterized SQL.
- `compose.yaml` wires the gateway, API and database together.
- `scripts/smoke.py` exercises validation, capture, duplicate handling and concurrent update protection.

### Two choices worth discussing

**Deduplication at the database.** Email addresses are trimmed and normalized before insertion. A unique constraint prevents concurrent requests for the same address from creating separate rows. The API returns HTTP 409 when the address already exists.

**Optimistic concurrency.** Each lead carries a version. Updates check that version in the same SQL statement that writes the change. When an operator submits an outdated form, the API returns HTTP 409 and asks them to refresh. This prevents a stale browser tab from silently overwriting another operator’s work.

## API

| Method | Route | Purpose |
| --- | --- | --- |
| GET | /api/health | Check database connectivity |
| POST | /api/leads | Capture an inquiry |
| GET | /api/leads | List the 200 most recent inquiries |
| GET | /api/leads/{id} | Read an inquiry |
| PUT | /api/leads/{id} | Change owner and status using the current version |

The demo accepts four statuses: New, Contacted, Qualified and Closed. All four are editable. The UI counters describe the same latest-200 snapshot used by the pipeline.

## Next changes

For a shared deployment, add authentication and authorization, separate public intake from the operator UI, replace startup schema creation with versioned migrations, and add pagination. The current repository keeps those decisions open so the capture-to-follow-up workflow stays easy to inspect and extend.

[Dernys Méndez Montero](https://www.linkedin.com/in/dernysbr/) · [KIRABIT Digital Solutions](https://kirabitbr.lovable.app)
