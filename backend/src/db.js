
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve('data');
fs.mkdirSync(dataDir, { recursive: true });

export const db = new Database(path.join(dataDir, 'recruitment.db'));

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

const hasColumn = (table, column) =>
  db.prepare(`PRAGMA table_info(${table})`)
    .all()
    .some((item) => item.name === column);

db.exec(`
  CREATE TABLE IF NOT EXISTS recruiters (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    team TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS requisitions (
    id INTEGER PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    department TEXT NOT NULL,
    location TEXT NOT NULL,
    recruiter_id INTEGER NOT NULL REFERENCES recruiters(id),
    status TEXT NOT NULL CHECK (status IN ('Open', 'Closed', 'On Hold')),
    opened_at TEXT NOT NULL,
    closed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS candidates (
    id INTEGER PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    source TEXT NOT NULL,
    location TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS recruitment_stages (
    id INTEGER PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    display_order INTEGER UNIQUE NOT NULL
  );

  CREATE TABLE IF NOT EXISTS applications (
    id INTEGER PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    candidate_id INTEGER NOT NULL REFERENCES candidates(id),
    requisition_id INTEGER NOT NULL REFERENCES requisitions(id),
    stage TEXT NOT NULL,
    status TEXT NOT NULL,
    applied_at TEXT NOT NULL,
    stage_updated_at TEXT NOT NULL,
    offered_at TEXT,
    offer_status TEXT,
    hired_at TEXT,
    stage_id INTEGER REFERENCES recruitment_stages(id),
        outcome TEXT NOT NULL DEFAULT 'Active'
      CHECK (outcome IN ('Active', 'Hired', 'Rejected', 'Withdrawn')),
    outcome_at TEXT,
    outcome_reason TEXT
  );

  CREATE TABLE IF NOT EXISTS stage_history (
    id INTEGER PRIMARY KEY,
    application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    stage_id INTEGER NOT NULL REFERENCES recruitment_stages(id),
    entered_at TEXT NOT NULL,
    exited_at TEXT,
    changed_by INTEGER REFERENCES recruiters(id),
    notes TEXT,
    CHECK (exited_at IS NULL OR exited_at >= entered_at)
  );

  CREATE TABLE IF NOT EXISTS interviews (
    id INTEGER PRIMARY KEY,
    application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    interview_type TEXT NOT NULL,
    scheduled_at TEXT NOT NULL,
    status TEXT NOT NULL CHECK (
      status IN ('Scheduled', 'Completed', 'Cancelled', 'Rescheduled', 'No Show')
    ),
    interviewer TEXT,
    feedback TEXT,
    rating INTEGER CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS stage_sla (
    id INTEGER PRIMARY KEY,
    stage_id INTEGER NOT NULL UNIQUE REFERENCES recruitment_stages(id),
    target_days INTEGER NOT NULL CHECK (target_days > 0),
    warning_days INTEGER NOT NULL CHECK (
      warning_days > 0 AND warning_days <= target_days
    )
  );
    CREATE TABLE IF NOT EXISTS recruiter_actions (
    id INTEGER PRIMARY KEY,
    application_id INTEGER REFERENCES applications(id) ON DELETE CASCADE,
    requisition_id INTEGER REFERENCES requisitions(id) ON DELETE CASCADE,
    recruiter_id INTEGER NOT NULL REFERENCES recruiters(id),
    action_type TEXT NOT NULL,
    description TEXT NOT NULL,
    due_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending'
      CHECK (status IN ('Pending', 'In Progress', 'Completed', 'Cancelled')),
    priority TEXT NOT NULL DEFAULT 'Medium'
      CHECK (priority IN ('Low', 'Medium', 'High')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TEXT,
    CHECK (application_id IS NOT NULL OR requisition_id IS NOT NULL)
  );
`);


const stages = [
  ['Applied', 1],
  ['Screening', 2],
  ['Interview', 3],
  ['Selected', 4],
  ['Offered', 5],
  ['Hired', 6]
];

const migrate = db.transaction(() => {
  // Additive migration: retain the existing application records.
  if (!hasColumn('applications', 'stage_id')) {
    db.exec(`
      ALTER TABLE applications
      ADD COLUMN stage_id INTEGER REFERENCES recruitment_stages(id)
    `);
  }

  if (!hasColumn('applications', 'outcome')) {
    db.exec(`
      ALTER TABLE applications
      ADD COLUMN outcome TEXT NOT NULL DEFAULT 'Active'
    `);
  }

  if (!hasColumn('applications', 'outcome_at')) {
    db.exec(`
      ALTER TABLE applications
      ADD COLUMN outcome_at TEXT
    `);
  }
    if (!hasColumn('applications', 'outcome_reason')) {
    db.exec(`
      ALTER TABLE applications
      ADD COLUMN outcome_reason TEXT
    `);
  }

  if (!hasColumn('recruitment_stages', 'display_name')) {
    db.exec(`
      ALTER TABLE recruitment_stages
      ADD COLUMN display_name TEXT
    `);
  }

  if (!hasColumn('recruitment_stages', 'pipeline_group')) {
    db.exec(`
      ALTER TABLE recruitment_stages
      ADD COLUMN pipeline_group TEXT
    `);
  }

  if (!hasColumn('interviews', 'feedback_status')) {
    db.exec(`
      ALTER TABLE interviews
      ADD COLUMN feedback_status TEXT NOT NULL DEFAULT 'Pending'
    `);
  }


  const insertStage = db.prepare(`
    INSERT INTO recruitment_stages (name, display_order)
    VALUES (?, ?)
    ON CONFLICT(name) DO UPDATE
    SET display_order = excluded.display_order
  `);

  for (const stage of stages) {
    insertStage.run(...stage);
  }
    const stageDisplayMappings = [
    ['Applied', 'Sourced', 'Sourced'],
    ['Screening', 'Screened', 'Screened'],
    ['Interview', 'Interview', 'Interview'],
    ['Selected', 'Selected', 'Offer'],
    ['Offered', 'Offer', 'Offer'],
    ['Hired', 'Joined', 'Joined']
  ];

  const updateStageDisplay = db.prepare(`
    UPDATE recruitment_stages
    SET display_name = ?, pipeline_group = ?
    WHERE name = ?
  `);

  for (const [name, displayName, pipelineGroup] of stageDisplayMappings) {
    updateStageDisplay.run(displayName, pipelineGroup, name);
  }

  db.exec(`
    UPDATE applications
       SET stage_id = (
         SELECT id
           FROM recruitment_stages
          WHERE recruitment_stages.name = applications.stage
       )
     WHERE stage_id IS NULL;

    UPDATE applications
       SET outcome = CASE
         WHEN stage = 'Hired' THEN 'Hired'
         ELSE 'Active'
       END
     WHERE outcome IS NULL OR outcome = '';

    UPDATE applications
       SET outcome_at = hired_at
     WHERE outcome = 'Hired'
       AND outcome_at IS NULL
       AND hired_at IS NOT NULL;
  `);

  const slaTargets = [
    ['Applied', 3, 2],
    ['Screening', 5, 3],
    ['Interview', 10, 7],
    ['Selected', 3, 2],
    ['Offered', 5, 3],
    ['Hired', 3, 2]
  ];

  const insertSla = db.prepare(`
    INSERT INTO stage_sla (stage_id, target_days, warning_days)
    SELECT id, ?, ?
      FROM recruitment_stages
     WHERE name = ?
    ON CONFLICT(stage_id) DO UPDATE SET
      target_days = excluded.target_days,
      warning_days = excluded.warning_days
  `);

  for (const [name, target, warning] of slaTargets) {
    insertSla.run(target, warning, name);
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_app_stage_id
      ON applications(stage_id);

    CREATE INDEX IF NOT EXISTS idx_app_stage_text
      ON applications(stage);

    CREATE INDEX IF NOT EXISTS idx_app_requisition
      ON applications(requisition_id);

    CREATE INDEX IF NOT EXISTS idx_app_candidate
      ON applications(candidate_id);

    CREATE INDEX IF NOT EXISTS idx_app_applied_at
      ON applications(applied_at);
    CREATE INDEX IF NOT EXISTS idx_app_stage_updated
  ON applications(stage_updated_at);

CREATE INDEX IF NOT EXISTS idx_app_hired_at
  ON applications(hired_at);
    
    CREATE INDEX IF NOT EXISTS idx_app_offer_status
      ON applications(offer_status);

    CREATE INDEX IF NOT EXISTS idx_app_outcome
      ON applications(outcome);

    CREATE INDEX IF NOT EXISTS idx_req_status
      ON requisitions(status);

    CREATE INDEX IF NOT EXISTS idx_req_opened_at
      ON requisitions(opened_at);

    CREATE INDEX IF NOT EXISTS idx_req_recruiter
      ON requisitions(recruiter_id);

    CREATE INDEX IF NOT EXISTS idx_candidate_name
      ON candidates(name);

    CREATE INDEX IF NOT EXISTS idx_candidate_source
      ON candidates(source);

    CREATE INDEX IF NOT EXISTS idx_history_application
      ON stage_history(application_id);

    CREATE INDEX IF NOT EXISTS idx_history_stage
      ON stage_history(stage_id);

    CREATE INDEX IF NOT EXISTS idx_history_entered
      ON stage_history(entered_at);

    CREATE INDEX IF NOT EXISTS idx_interviews_application
      ON interviews(application_id);

    CREATE INDEX IF NOT EXISTS idx_interviews_schedule
      ON interviews(scheduled_at);

    CREATE INDEX IF NOT EXISTS idx_interviews_status
      ON interviews(status);
        CREATE INDEX IF NOT EXISTS idx_actions_status_due
      ON recruiter_actions(status, due_at);

    CREATE INDEX IF NOT EXISTS idx_actions_recruiter
      ON recruiter_actions(recruiter_id, status);

    CREATE INDEX IF NOT EXISTS idx_actions_application
      ON recruiter_actions(application_id);

    CREATE INDEX IF NOT EXISTS idx_actions_requisition
      ON recruiter_actions(requisition_id);

    CREATE INDEX IF NOT EXISTS idx_interviews_feedback
      ON interviews(feedback_status);

    CREATE INDEX IF NOT EXISTS idx_app_outcome_at
      ON applications(outcome_at);
  `);
});

migrate();

const invalidStageRows = db.prepare(`
  SELECT COUNT(*) AS count
    FROM applications
   WHERE stage_id IS NULL
`).get().count;

if (invalidStageRows > 0) {
  throw new Error(
    `${invalidStageRows} application(s) have an unknown stage. ` +
    'Check applications.stage values before starting the API.'
  );
}
