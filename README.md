# Firstsource Recruitment Dashboard

## About the Project

The Firstsource Recruitment Dashboard is a web application developed to provide a clear overview of recruitment activities. It helps monitor job openings, track candidates through different recruitment stages, and review hiring progress through a single dashboard.

## Key Features

- View important recruitment statistics and summaries.
- Track candidates across different recruitment stages.
- Monitor the recruitment funnel and candidate drop-offs.
- View and search candidate and job requisition details.
- Track offers released and accepted.
- Review recruiter-wise performance.
- Analyse candidate sources.
- Monitor interview schedules and pending feedback.
- View recruitment timelines and requisition ageing.
- Export recruitment reports.

## Functional Requirements

- Display recruitment statistics and dashboard summaries.
- Track candidate progress through recruitment stages.
- Monitor job requisitions and their status.
- Search and filter candidate records.
- View recruitment funnel and candidate drop-offs.
- Track offer status and recruiter performance.
- Monitor interview feedback and recruitment timelines.
- Export recruitment data and reports.

## Non-Functional Requirements

- Load dashboard data efficiently.
- Provide a simple and easy-to-use interface.
- Support different screen sizes.
- Handle errors and maintain consistent data.
- Validate user inputs and protect configuration details.
- Keep the application modular and easy to maintain.
- Support efficient data retrieval as records increase.
- Work with commonly used modern browsers.

## Technologies Used

- **Frontend:** React.js, Vite, Material UI
- **Charts:** Recharts
- **Backend:** Node.js, Express.js
- **Database:** SQLite
- **Other Tools:** Git, GitHub, Zod and node-cache

## Database

The application uses SQLite to store recruitment-related information. The database includes:

- Recruiter details
- Job requisitions
- Candidate information
- Recruitment stages
- Candidate applications
- Recruitment stage history
- Interview schedules and feedback
- Stage-wise SLA details

## Running the Project

**Prerequisites:** Node.js 20 or later and npm 10 or later.

### Backend

```bash
cd backend
npm install
npm run seed
npm run dev
```

The backend runs at `http://localhost:4000`.

### Frontend

Open a separate terminal and run:

```bash
cd frontend
npm install
npm run dev
```

The frontend runs at `http://localhost:5173`.

## Note

This project uses sample recruitment data for demonstration purposes and is not connected to Firstsource's live recruitment systems.