# Complete implementation and handover guide

## Run locally
1. Install Node.js 20+ and VS Code.
2. Extract the ZIP and open the root folder in VS Code.
3. Terminal A: `cd backend`, `npm install`, `npm run seed`, `npm run dev`.
4. Terminal B: `cd frontend`, `npm install`, `npm run dev`.
5. Open http://localhost:5173.

## Included
- Overview KPIs and charts: funnel, stage distribution, offers, recruiter performance, candidate sources and requisition ageing.
- Applications, candidates, requisitions and positions pages with search and pagination.
- Recruiter performance page.
- Collapsible sidebar, notifications menu and profile menu.
- Dashboard response caching, API validation, database indexes and CSV report export.
- Synthetic SQLite seed data.

## Metric definitions
- Open requisitions: status is Open.
- Pipeline candidates: distinct candidates not currently Hired or Rejected.
- Average time to hire: average calendar days from application to hire for hired applications.
- Offer acceptance: accepted offers divided by released offers.
- Funnel: cumulative counts by furthest stage reached.
- Requisition ageing: days since opening for open requisitions.

## Manual acceptance tests
- Check `http://localhost:4000/api/health`.
- Confirm dashboard KPIs and charts populate.
- Visit every sidebar page.
- Search a candidate and check matching results.
- Filter applications by stage.
- Change page size and paginate.
- Open notification and profile menus.
- Download the CSV report and open it in Excel.
- Stop the backend and confirm a readable error appears.
- Resize to tablet width and verify layout.

## Prototype boundaries
- Synthetic data only; no live Firstsource systems are connected.
- No authentication or production access controls.
- Notifications are sample notices.
- No create/edit/delete candidate workflows; the assignment is an analytics prototype.
