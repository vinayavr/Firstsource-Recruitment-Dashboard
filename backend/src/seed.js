import { db } from './db.js';

const existing = db.prepare('SELECT COUNT(*) AS count FROM applications').get().count;
if (existing > 0) {
  console.log(`Database already contains ${existing} applications. Seed skipped.`);
  process.exit(0);
}

const recruiters = [
  'Aarav Menon',
  'Meera Nair',
  'Rohan Shah',
  'Ananya Iyer',
  'Kabir Rao',
  'Diya Thomas'
];
const teams = ['Technology', 'Operations', 'Healthcare', 'Finance'];
const requisitionTitles = [
  'Software Engineer', 'Data Analyst', 'Customer Experience Associate',
  'QA Engineer', 'HR Operations Specialist', 'Cloud Support Engineer',
  'Business Analyst', 'Product Designer', 'Recruitment Coordinator',
  'Backend Developer', 'Frontend Developer', 'AI/ML Engineer'
];
const locations = ['Chennai', 'Bengaluru', 'Hyderabad', 'Mumbai', 'Pune', 'Remote'];
const sources = [
  'LinkedIn', 'Employee Referral', 'Careers Website',
  'Job Portal', 'Campus', 'Agency'
];
const stages = ['Applied', 'Screening', 'Interview', 'Selected', 'Offered', 'Hired'];
const stageIds = Object.fromEntries(
  db.prepare('SELECT id, name FROM recruitment_stages').all().map((row) => [row.name, row.id])
);

const firstNames = [
  'Ishaan', 'Aditi', 'Vihaan', 'Saanvi', 'Arjun', 'Anaya', 'Reyansh',
  'Myra', 'Advait', 'Kiara', 'Dev', 'Tara', 'Neil', 'Ira', 'Kabir'
];
const lastNames = [
  'Sharma', 'Iyer', 'Nair', 'Reddy', 'Patel', 'Mehta',
  'Rao', 'Menon', 'Das', 'Kapoor', 'Thomas', 'Gupta'
];

const isoDate = (date) => date.toISOString().slice(0, 10);
const addDays = (date, days) => {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
};
const today = new Date();
today.setUTCHours(0, 0, 0, 0);

const seed = db.transaction(() => {
  const insertRecruiter = db.prepare('INSERT INTO recruiters (name, team) VALUES (?, ?)');
  recruiters.forEach((name, index) => insertRecruiter.run(name, teams[index % teams.length]));

  const insertRequisition = db.prepare(`
    INSERT INTO requisitions
      (code, title, department, location, recruiter_id, status, opened_at, closed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (let i = 0; i < 54; i += 1) {
    const opened = addDays(today, -(12 + (i * 7) % 125));
    const status = i % 7 === 0 ? 'Closed' : i % 11 === 0 ? 'On Hold' : 'Open';
    const closed = status === 'Closed' ? isoDate(addDays(today, -((i % 9) + 1))) : null;

    insertRequisition.run(
      `REQ-${String(i + 1).padStart(4, '0')}`,
      requisitionTitles[i % requisitionTitles.length],
      teams[i % teams.length],
      locations[i % locations.length],
      (i % recruiters.length) + 1,
      status,
      isoDate(opened),
      closed
    );
  }

  const insertCandidate = db.prepare(`
    INSERT INTO candidates (code, name, email, source, location)
    VALUES (?, ?, ?, ?, ?)
  `);

  
      const insertApplication = db.prepare(`
    INSERT INTO applications
      (code, candidate_id, requisition_id, stage, status, applied_at,
       stage_updated_at, offered_at, offer_status, hired_at, stage_id,
       outcome, outcome_at, outcome_reason)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertHistory = db.prepare(`
  INSERT INTO stage_history
    (application_id, stage_id, entered_at, exited_at, changed_by, notes)
  VALUES (?, ?, ?, ?, ?, ?)
  `);

  
    const insertInterview = db.prepare(`
    INSERT INTO interviews
      (application_id, interview_type, scheduled_at, status,
       interviewer, feedback, rating, feedback_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
    const insertAction = db.prepare(`
    INSERT INTO recruiter_actions
      (application_id, requisition_id, recruiter_id, action_type,
       description, due_at, status, priority)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
    const requisitions = db.prepare(`
    SELECT id, status, opened_at
    FROM requisitions
    ORDER BY id
  `).all();

  const openRequisitions = requisitions.filter(
    (requisition) => requisition.status === 'Open'
  );
  for (let i = 0; i < 620; i += 1) {
    const candidateName =
      `${firstNames[i % firstNames.length]} ${lastNames[(i * 7) % lastNames.length]}`;
    const source = sources[i % sources.length];
    const candidateLocation = locations[(i * 3) % locations.length];

    insertCandidate.run(
      `CAN-${String(i + 1).padStart(5, '0')}`,
      candidateName,
      `candidate${i + 1}@example.test`,
      source,
      candidateLocation
    );

    const stage = stages[(i * 13 + Math.floor(i / 7)) % stages.length];
    const currentStageIndex = stages.indexOf(stage);

    const isRejected = stage !== 'Hired' && i % 11 === 0;
    const isWithdrawn = stage !== 'Hired' && !isRejected && i % 17 === 0;

    const outcome = stage === 'Hired'
      ? 'Hired'
      : isRejected
        ? 'Rejected'
        : isWithdrawn
          ? 'Withdrawn'
          : 'Active';

    const applicationRequisition = outcome === 'Active'
      ? openRequisitions[i % openRequisitions.length]
      : requisitions[i % requisitions.length];

    const requisitionOpened = new Date(
      `${applicationRequisition.opened_at}T00:00:00.000Z`
    );

    const generatedAppliedDate = addDays(
      today,
      -(5 + (i * 11) % 150)
    );

    const applied = generatedAppliedDate < requisitionOpened
      ? requisitionOpened
      : generatedAppliedDate;

    const elapsedDays = Math.floor(
      (today.getTime() - applied.getTime()) / 86400000
    );

    const offered = ['Offered', 'Hired'].includes(stage) &&
      outcome !== 'Rejected' &&
      outcome !== 'Withdrawn'
      ? addDays(
          applied,
          Math.min(20, Math.max(1, elapsedDays))
        )
      : null;

    const hired = stage === 'Hired'
      ? addDays(
          applied,
          Math.min(25 + (i % 25), elapsedDays)
        )
      : null;

    const offerStatus = offered
      ? (stage === 'Hired' || i % 3 !== 0 ? 'Accepted' : 'Released')
      : null;

    const stageUpdated = hired || offered || addDays(
      applied,
      Math.min(elapsedDays, 2 + (i % 18))
    );

    const legacyStatus = outcome === 'Hired'
  ? 'Hired'
  : outcome === 'Rejected'
    ? 'Rejected'
    : outcome === 'Withdrawn'
      ? 'Withdrawn'
      : stage === 'Selected'
        ? 'In Progress'
        : stage === 'Offered'
          ? 'Offer'
          : 'Active';

    const outcomeAt = outcome === 'Hired'
      ? isoDate(hired)
      : outcome === 'Rejected' || outcome === 'Withdrawn'
        ? isoDate(
            addDays(
              applied,
              Math.max(
                Math.floor(elapsedDays * 0.8),
                Math.floor(
                  elapsedDays * currentStageIndex /
                  (currentStageIndex + 1)
                )
              )
            )
          )
        : null;

    const outcomeReason = outcome === 'Rejected'
      ? [
          'Skills mismatch',
          'Experience requirements not met',
          'Interview assessment',
          'Role requirements mismatch'
        ][i % 4]
      : outcome === 'Withdrawn'
        ? [
            'Candidate withdrew',
            'Accepted another opportunity',
            'No longer interested'
          ][i % 3]
        : null;
const applicationResult = insertApplication.run(
  `APP-${String(i + 1).padStart(5, '0')}`,
  i + 1,
  applicationRequisition.id,
  stage,
  legacyStatus,
  isoDate(applied),
  isoDate(stageUpdated),
  offered ? isoDate(offered) : null,
  offerStatus,
  hired ? isoDate(hired) : null,
  stageIds[stage],
  outcome,
  outcomeAt,
  outcomeReason
);

const applicationId = Number(applicationResult.lastInsertRowid);

// Generate history for every stage reached by this application.


for (let stageIndex = 0; stageIndex <= currentStageIndex; stageIndex += 1) {
  const entered = addDays(
    applied,
    Math.floor((elapsedDays * stageIndex) / (currentStageIndex + 1))
  );

  const exited = stageIndex < currentStageIndex
  ? addDays(
      applied,
      Math.floor((elapsedDays * (stageIndex + 1)) / (currentStageIndex + 1))
    )
  : (outcome === 'Rejected' || outcome === 'Withdrawn')
    ? new Date(`${outcomeAt}T00:00:00.000Z`)
    : null;
  

  insertHistory.run(
    applicationId,
    stageIds[stages[stageIndex]],
    isoDate(entered),
    exited ? isoDate(exited) : null,
    ((i + stageIndex) % recruiters.length) + 1,
    `Synthetic demo history: ${stages[stageIndex]} stage`
  );
}

// Generate an interview record for applications that reached Interview.
// Generate interview records only for applications that reached Interview.
// Generate interview records only for applications that reached Interview.
if (currentStageIndex >= 2) {
  const isTerminalOutcome = [
    'Hired',
    'Rejected',
    'Withdrawn'
  ].includes(outcome);

  const isOpenRequisition =
    applicationRequisition.status === 'Open';

  const interviewStatus = isTerminalOutcome
    ? (i % 10 === 0 ? 'Cancelled' : 'Completed')
    : !isOpenRequisition
      ? 'Cancelled'
      : i % 10 === 0
        ? 'Cancelled'
        : i % 4 === 0
          ? 'Scheduled'
          : 'Completed';

  let interviewDate;

  if (interviewStatus === 'Scheduled') {
    interviewDate = addDays(today, 1 + (i % 7));
  } else {
    const proposedDays = Math.floor(
      elapsedDays * 2 / (currentStageIndex + 1)
    );

    interviewDate = addDays(
      applied,
      Math.max(0, Math.min(elapsedDays, proposedDays))
    );

    if (isTerminalOutcome && outcomeAt) {
      const terminalDate = new Date(
        `${outcomeAt}T00:00:00.000Z`
      );

      if (interviewDate > terminalDate) {
        interviewDate = terminalDate;
      }
    }
  }

  insertInterview.run(
    applicationId,
    i % 2 === 0 ? 'Technical' : 'HR',
    `${isoDate(interviewDate)} 10:00:00`,
    interviewStatus,
    recruiters[i % recruiters.length],
    interviewStatus === 'Completed'
      ? 'Synthetic interview feedback for demonstration.'
      : null,
    interviewStatus === 'Completed'
      ? (i % 5) + 1
      : null,
    interviewStatus === 'Completed'
      ? 'Submitted'
      : 'Not Required'
  );
}
  // Create recruiter follow-up tasks for active applications.
    if (outcome === 'Active' && i % 5 === 0) {
      const actionType =
        currentStageIndex < 2 ? 'Application Review' :
        currentStageIndex === 2 ? 'Interview Feedback' :
        currentStageIndex === 3 ? 'Selection Review' :
        currentStageIndex === 4 ? 'Offer Follow-up' :
        'Candidate Follow-up';

      const actionDue = addDays(today, (i % 7) - 3);

      insertAction.run(
        applicationId,
        null,
        (i % recruiters.length) + 1,
        actionType,
        `Review ${candidateName} - ${actionType}`,
        `${isoDate(actionDue)} 17:00:00`,
        i % 4 === 0 ? 'In Progress' : 'Pending',
        i % 3 === 0 ? 'High' : 'Medium'
      );
    }
  }
    // Create follow-up tasks for open requisitions aged 60 days or more.
  const agedRequisitions = db.prepare(`
    SELECT id, code, title, recruiter_id
    FROM requisitions
    WHERE status = 'Open'
      AND julianday('now') - julianday(opened_at) >= 60
  `).all();

  for (const req of agedRequisitions) {
    insertAction.run(
      null,
      req.id,
      req.recruiter_id,
      'Requisition Ageing Review',
      `Review ageing requisition ${req.code} - ${req.title}`,
      `${isoDate(today)} 17:00:00`,
      'Pending',
      'High'
    );
  }
  });

seed();

console.log(
  'Seeded recruiters, requisitions, candidates, applications, stage history, interviews and recruiter actions.'
);