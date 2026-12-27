# Firstsource Recruitment Pipeline Dashboard

A functional demonstration prototype built with React, Vite, Material UI, Recharts, Node.js, Express and SQLite. All records are synthetic demonstration data.

## Requirements

- Node.js 20 or later
- npm 10 or later

## Run locally

### Backend

```powershell
cd backend
npm install
npm run seed
npm run dev
```

The API runs at `http://localhost:4000`. The SQLite database is created at `backend/data/recruitment.db`.

### Frontend

Open a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

The Vite development server proxies `/api` requests to the backend.

## Database schema

The database has five tables:

| Table | Purpose |
|---|---|
| `recruiters` | Recruiter information |
| `requisitions` | Open, closed and on-hold job requisitions |
| `candidates` | Candidate details and source |
| `recruitment_stages` | Six standard recruitment stages and their order |
| `applications` | Candidate applications, current stage and offer/hire dates |

The migration in `backend/src/db.js` is backward-compatible with the earlier four-table database: it creates `recruitment_stages`, adds `applications.stage_id` if missing, and backfills it from the existing `applications.stage` text field. It does not delete existing records or drop legacy fields.

## Fixed recruitment stages

1. Applied
2. Screening
3. Interview
4. Selected
5. Offered
6. Hired

The `stage_id` foreign key is the canonical stage reference. The legacy `stage` text and `status` fields are retained for compatibility with the existing prototype and CSV output.

## Dashboard metric definitions

- **Open requisitions:** requisitions where `status = 'Open'`.
- **Candidates in pipeline:** distinct candidates with an application whose current stage is not Hired.
- **Candidates by stage:** applications grouped by their current stage.
- **Recruitment funnel:** cumulative application counts by current stage order. In this synthetic dataset, current stage is treated as the furthest stage reached. This is not a historical conversion report.
- **Offers released:** applications with a non-null `offered_at` date.
- **Offers accepted:** applications with a non-null `offered_at` date and `offer_status = 'Accepted'`.
- **Recruiter performance:** application and hired-application counts grouped by the recruiter assigned to the requisition.
- **Source distribution:** distinct candidates grouped by source.
- **Average time to hire:** average `hired_at - applied_at` in days for applications with a Hired stage and a non-null `hired_at`.
- **Requisition ageing:** current date minus `opened_at` for requisitions whose status is Open.

`offer_status = 'Released'` means an offer has been released but is not marked Accepted in this sample dataset. It is not an additional offer-release count. The total released count comes from `offered_at`.

## API endpoints

### Health and reference data

- `GET /api/health`
- `GET /api/recruitment-stages`
- `GET /api/recruiters`

### Dashboard

- `GET /api/dashboard/summary`
- `GET /api/dashboard/stages`
- `GET /api/dashboard/funnel`
- `GET /api/dashboard/offers`
- `GET /api/dashboard/recruiters`
- `GET /api/dashboard/sources`
- `GET /api/dashboard/ageing`

### Records

- `GET /api/applications`
- `GET /api/applications/:id`
- `GET /api/candidates`
- `GET /api/candidates/:id`
- `GET /api/requisitions`
- `GET /api/requisitions/:id`
- `GET /api/positions`

### Export and notifications

- `GET /api/reports/export`
- `GET /api/notifications`

## List API query parameters

Supported list parameters include:

- `page` (default 1)
- `limit` (default 10, maximum 100)
- `search`
- `sortBy`
- `order` (`asc` or `desc`)
- `stage`
- `status`
- `source`
- `department`
- `location`
- `recruiterId`
- `requisitionId`

Only fields explicitly allowed by each endpoint can be used for sorting. Filtering and pagination are performed in SQLite.

Example:

```text
/api/applications?page=1&limit=10&search=engineer&stage=Interview&sortBy=appliedAt&order=desc
```

## Performance and reliability

- Parameterised SQL queries.
- Server-side pagination, filtering and sorting.
- Indexes on common join and filter columns.
- 30-second in-memory cache for dashboard aggregations.
- JSON API responses and consistent error responses.
- Query validation using Zod.
- SQLite foreign-key enforcement.
- CSV output with one application per row.

## Notes

This is a sample prototype, not connected to Firstsource systems. Names, email addresses and recruitment records are synthetic. Do not load real candidate or employee information without authorisation. Authentication and role-based access control are not included because they were not specified for this local demonstration prototype.
