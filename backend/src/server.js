import express from 'express';
import cors from 'cors';
import NodeCache from 'node-cache';
import { z } from 'zod';
import { db } from './db.js';

const app = express();
const cache = new NodeCache({ stdTTL: 30, checkperiod: 60 });
const PORT = Number(process.env.PORT || 4000);

app.use(cors());
app.use(express.json({ limit: '1mb' }));

const stages = db.prepare(`
  SELECT id, name, display_order
    FROM recruitment_stages
   ORDER BY display_order
`).all();

const stageNameToId = new Map(stages.map((stage) => [stage.name, stage.id]));

const fail = (res, message = 'Request could not be completed', status = 500) =>
  res.status(status).json({ success: false, error: message });

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(120).optional().default(''),
  sortBy: z.string().optional().default('id'),
  order: z.enum(['asc', 'desc']).optional().default('desc'),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  stage: z.string().optional(),
  status: z.string().optional(),
  source: z.string().optional(),
  department: z.string().optional(),
  location: z.string().optional(),
  recruiterId: z.coerce.number().int().positive().optional(),
  requisitionId: z.coerce.number().int().positive().optional()
});

function parseListQuery(req, res) {
  const parsed = paginationSchema.safeParse(req.query);
  if (!parsed.success) {
    fail(res, 'Invalid query parameters', 400);
    return null;
  }
  return {
    ...parsed.data,
    order: parsed.data.sortOrder || parsed.data.order
  };
}

function makeWhere(clauses, values) {
  return clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
}

function sendPaged({
  req,
  res,
  fromSql,
  selectSql,
  buildFilters,
  allowedSort,
  defaultSort = 'id'
}) {
  const query = parseListQuery(req, res);
  if (!query) return;

  const sortColumn = allowedSort[query.sortBy];
  if (!sortColumn) return fail(res, 'Unsupported sort field', 400);

  const { clauses, values } = buildFilters(query);
  const whereSql = makeWhere(clauses, values);
  const total = db.prepare(`SELECT COUNT(*) AS count ${fromSql} ${whereSql}`).get(...values).count;
  const rows = db.prepare(`
    ${selectSql}
    ${fromSql}
    ${whereSql}
    ORDER BY ${sortColumn} ${query.order.toUpperCase()}
    LIMIT ? OFFSET ?
  `).all(...values, query.limit, (query.page - 1) * query.limit);

  res.json({
    success: true,
    data: rows,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit)
    }
  });
}

const searchLike = (value) => `%${value}%`;

app.get('/api/health', (_req, res) => {
  res.json({ success: true, status: 'ok' });
});

app.get('/api/recruitment-stages', (_req, res) => {
  res.json({ success: true, data: stages });
});

app.get('/api/dashboard/:kind', (req, res) => {
  const { kind } = req.params;
  const cacheKey = `dashboard:${kind}`;
  const cached = cache.get(cacheKey);
  if (cached) return res.json({ success: true, data: cached, cached: true });

  try {
    let data;

    switch (kind) {
      case 'summary': {
        const openRequisitions = db.prepare(`
          SELECT COUNT(*) AS count FROM requisitions WHERE status = 'Open'
        `).get().count;

        // Pipeline means applications currently in a non-hired stage.
        const pipelineCandidates = db.prepare(`
  SELECT COUNT(DISTINCT candidate_id) AS count
    FROM applications
   WHERE outcome = 'Active'
`).get().count;

        const averageTimeToHire = db.prepare(`
          SELECT AVG(julianday(hired_at) - julianday(applied_at)) AS average
            FROM applications
           WHERE stage_id = ? AND hired_at IS NOT NULL
        `).get(stageNameToId.get('Hired')).average;

        const offersReleased = db.prepare(`
          SELECT COUNT(*) AS count
            FROM applications
           WHERE offered_at IS NOT NULL
        `).get().count;

        const offersAccepted = db.prepare(`
          SELECT COUNT(*) AS count
            FROM applications
           WHERE offered_at IS NOT NULL AND offer_status = 'Accepted'
        `).get().count;

        data = {
          openRequisitions,
          pipelineCandidates,
          averageTimeToHire: Math.round(averageTimeToHire || 0),
          offersReleased,
          offersAccepted,
          offerAcceptance: offersReleased
            ? Math.round((offersAccepted / offersReleased) * 100)
            : 0
        };
        break;
      }

      case 'stages':
        data = stages.map((stage) => ({
          stage: stage.name,
          count: db.prepare(`
            SELECT COUNT(*) AS count FROM applications WHERE stage_id = ?
          `).get(stage.id).count
        }));
        break;

      case 'funnel':
        // Current stage is treated as the furthest stage reached in this
        // synthetic dataset. Counts are cumulative by the fixed stage order.
        data = stages.map((stage) => ({
          stage: stage.name,
          count: db.prepare(`
            SELECT COUNT(*) AS count
              FROM applications
             WHERE stage_id >= ?
          `).get(stage.id).count
        }));
        break;

      case 'offers': {
        const released = db.prepare(`
          SELECT COUNT(*) AS count FROM applications WHERE offered_at IS NOT NULL
        `).get().count;
        const accepted = db.prepare(`
          SELECT COUNT(*) AS count
            FROM applications
           WHERE offered_at IS NOT NULL AND offer_status = 'Accepted'
        `).get().count;
        data = [
          { name: 'Released', value: released },
          { name: 'Accepted', value: accepted }
        ];
        break;
      }

      case 'recruiters':
        data = db.prepare(`
          SELECT
            r.id AS recruiterId,
            r.name AS recruiter,
            COUNT(a.id) AS applications,
            SUM(CASE WHEN a.stage_id = ? THEN 1 ELSE 0 END) AS hired
          FROM recruiters r
          LEFT JOIN requisitions q ON q.recruiter_id = r.id
          LEFT JOIN applications a ON a.requisition_id = q.id
          GROUP BY r.id, r.name
          ORDER BY applications DESC, r.name ASC
        `).all(stageNameToId.get('Hired'));
        break;

      case 'sources':
        data = db.prepare(`
          SELECT c.source AS name, COUNT(DISTINCT c.id) AS value
            FROM candidates c
            JOIN applications a ON a.candidate_id = c.id
           GROUP BY c.source
           ORDER BY value DESC, c.source ASC
        `).all();
        break;

      case 'ageing':
        data = db.prepare(`
          SELECT
            CASE
              WHEN julianday('now') - julianday(opened_at) < 30 THEN '0–29 days'
              WHEN julianday('now') - julianday(opened_at) < 60 THEN '30–59 days'
              WHEN julianday('now') - julianday(opened_at) < 90 THEN '60–89 days'
              ELSE '90+ days'
            END AS bucket,
            COUNT(*) AS count
          FROM requisitions
          WHERE status = 'Open'
          GROUP BY bucket
          ORDER BY MIN(julianday('now') - julianday(opened_at))
        `).all();
        break;

      default:
        return fail(res, 'Dashboard endpoint not found', 404);
    }

    cache.set(cacheKey, data);
    return res.json({ success: true, data });
  } catch (error) {
    console.error(`Dashboard ${kind} failed:`, error);
    return fail(res);
  }
});

const applicationFrom = `
  FROM applications a
  JOIN candidates c ON c.id = a.candidate_id
  JOIN requisitions q ON q.id = a.requisition_id
  JOIN recruitment_stages rs ON rs.id = a.stage_id
  LEFT JOIN recruiters r ON r.id = q.recruiter_id
`;

const applicationSelect = `
  SELECT
    a.id,
    a.code AS applicationCode,
    c.id AS candidateId,
    c.name AS candidate,
    c.email,
    c.source,
    c.location AS candidateLocation,
    q.id AS requisitionId,
    q.code AS requisitionCode,
    q.title AS position,
    q.department,
    q.recruiter_id AS recruiterId,
    r.name AS recruiter,
    rs.name AS stage,
    a.status,
    a.applied_at AS appliedAt,
    a.stage_updated_at AS stageUpdatedAt,
    a.offered_at AS offeredAt,
    a.offer_status AS offerStatus,
    a.hired_at AS hiredAt,
    a.outcome,
    a.outcome_at AS outcomeAt,
    a.outcome_reason AS outcomeReason
`;

function applicationFilters(query) {
  const clauses = [];
  const values = [];

  if (query.search) {
    clauses.push(`(
      c.name LIKE ? OR c.email LIKE ? OR a.code LIKE ? OR
      q.code LIKE ? OR q.title LIKE ?
    )`);
    values.push(...Array(5).fill(searchLike(query.search)));
  }
  if (query.stage) {
    const stageId = stageNameToId.get(query.stage);
    if (!stageId) clauses.push('1 = 0');
    else {
      clauses.push('a.stage_id = ?');
      values.push(stageId);
    }
  }
  if (query.status) {
    clauses.push('a.status = ?');
    values.push(query.status);
  }
  if (query.source) {
    clauses.push('c.source = ?');
    values.push(query.source);
  }
  if (query.recruiterId) {
    clauses.push('q.recruiter_id = ?');
    values.push(query.recruiterId);
  }
  if (query.requisitionId) {
    clauses.push('a.requisition_id = ?');
    values.push(query.requisitionId);
  }

  return { clauses, values };
}

app.get('/api/applications', (req, res) => {
  try {
    return sendPaged({
      req,
      res,
      fromSql: applicationFrom,
      selectSql: applicationSelect,
      buildFilters: applicationFilters,
      allowedSort: {
        id: 'a.id',
        appliedAt: 'a.applied_at',
        candidate: 'c.name',
        stage: 'rs.display_order',
        source: 'c.source',
        position: 'q.title'
      }
    });
  } catch (error) {
    console.error('Applications list failed:', error);
    return fail(res);
  }
});

app.get('/api/applications/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return fail(res, 'Invalid application ID', 400);
  try {
    const row = db.prepare(`${applicationSelect} ${applicationFrom} WHERE a.id = ?`).get(id);
    if (!row) return fail(res, 'Application not found', 404);
    return res.json({ success: true, data: row });
  } catch (error) {
    console.error('Application detail failed:', error);
    return fail(res);
  }
});

const candidateFrom = 'FROM candidates c';
const candidateSelect = `
  SELECT c.id, c.code, c.name, c.email, c.source, c.location
`;
function candidateFilters(query) {
  const clauses = [];
  const values = [];
  if (query.search) {
    clauses.push('(c.name LIKE ? OR c.email LIKE ? OR c.code LIKE ?)');
    values.push(...Array(3).fill(searchLike(query.search)));
  }
  if (query.source) {
    clauses.push('c.source = ?');
    values.push(query.source);
  }
  if (query.location) {
    clauses.push('c.location = ?');
    values.push(query.location);
  }
  return { clauses, values };
}

app.get('/api/candidates', (req, res) => {
  try {
    return sendPaged({
      req, res,
      fromSql: candidateFrom,
      selectSql: candidateSelect,
      buildFilters: candidateFilters,
      allowedSort: { id: 'c.id', name: 'c.name', source: 'c.source', location: 'c.location' }
    });
  } catch (error) {
    console.error('Candidates list failed:', error);
    return fail(res);
  }
});

app.get('/api/candidates/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return fail(res, 'Invalid candidate ID', 400);
  const row = db.prepare('SELECT * FROM candidates WHERE id = ?').get(id);
  if (!row) return fail(res, 'Candidate not found', 404);
  return res.json({ success: true, data: row });
});

const requisitionFrom = `
  FROM requisitions q
  JOIN recruiters r ON r.id = q.recruiter_id
`;
const requisitionSelect = `
  SELECT
    q.id, q.code, q.title, q.department, q.location,
    q.recruiter_id AS recruiterId, r.name AS recruiter,
    q.status, q.opened_at, q.closed_at
`;

function requisitionFilters(query) {
  const clauses = [];
  const values = [];
  if (query.search) {
    clauses.push('(q.title LIKE ? OR q.code LIKE ? OR q.department LIKE ? OR r.name LIKE ?)');
    values.push(...Array(4).fill(searchLike(query.search)));
  }
  if (query.status) {
    clauses.push('q.status = ?');
    values.push(query.status);
  }
  if (query.department) {
    clauses.push('q.department = ?');
    values.push(query.department);
  }
  if (query.recruiterId) {
    clauses.push('q.recruiter_id = ?');
    values.push(query.recruiterId);
  }
  return { clauses, values };
}

app.get('/api/requisitions', (req, res) => {
  try {
    return sendPaged({
      req, res,
      fromSql: requisitionFrom,
      selectSql: requisitionSelect,
      buildFilters: requisitionFilters,
      allowedSort: {
        id: 'q.id',
        title: 'q.title',
        openedAt: 'q.opened_at',
        status: 'q.status',
        department: 'q.department'
      }
    });
  } catch (error) {
    console.error('Requisitions list failed:', error);
    return fail(res);
  }
});

app.get('/api/requisitions/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return fail(res, 'Invalid requisition ID', 400);
  const row = db.prepare(`${requisitionSelect} ${requisitionFrom} WHERE q.id = ?`).get(id);
  if (!row) return fail(res, 'Requisition not found', 404);
  return res.json({ success: true, data: row });
});

app.get('/api/positions', (req, res) => {
  try {
    const query = parseListQuery(req, res);
    if (!query) return;
    const clauses = [];
    const values = [];
    if (query.search) {
      clauses.push('(title LIKE ? OR code LIKE ? OR department LIKE ?)');
      values.push(...Array(3).fill(searchLike(query.search)));
    }
    if (query.status) {
      clauses.push('status = ?');
      values.push(query.status);
    }
    const whereSql = makeWhere(clauses, values);
    const allowed = { id: 'id', title: 'title', status: 'status' };
    if (!allowed[query.sortBy]) return fail(res, 'Unsupported sort field', 400);
    const total = db.prepare(`SELECT COUNT(*) AS count FROM requisitions ${whereSql}`).get(...values).count;
    const data = db.prepare(`
      SELECT id, code, title, department, location, status, opened_at
        FROM requisitions
        ${whereSql}
       ORDER BY ${allowed[query.sortBy]} ${query.order.toUpperCase()}
       LIMIT ? OFFSET ?
    `).all(...values, query.limit, (query.page - 1) * query.limit);
    return res.json({
      success: true,
      data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit)
      }
    });
  } catch (error) {
    console.error('Positions list failed:', error);
    return fail(res);
  }
});

app.get('/api/recruiters', (_req, res) => {
  const data = db.prepare(`
    SELECT id, name, team FROM recruiters ORDER BY name
  `).all();
  return res.json({ success: true, data });
});

app.get('/api/reports/export', (_req, res) => {
  try {
    const rows = db.prepare(`
      SELECT
        a.code AS application_id,
        c.name AS candidate,
        c.email,
        q.code AS requisition,
        q.title AS position,
        rs.name AS stage,
        a.status,
        c.source,
        a.applied_at AS applied_date,
        a.offered_at AS offer_date,
        a.offer_status,
        a.hired_at AS hired_date
      FROM applications a
      JOIN candidates c ON c.id = a.candidate_id
      JOIN requisitions q ON q.id = a.requisition_id
      JOIN recruitment_stages rs ON rs.id = a.stage_id
      ORDER BY a.applied_at DESC
    `).all();

    const columns = Object.keys(rows[0] || {
      application_id: '', candidate: '', email: '', requisition: '',
      position: '', stage: '', status: '', source: '', applied_date: '',
      offer_date: '', offer_status: '', hired_date: ''
    });
    const escapeCsv = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const csv = [
      columns.map(escapeCsv).join(','),
      ...rows.map((row) => columns.map((column) => escapeCsv(row[column])).join(','))
    ].join('\r\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="recruitment-report.csv"');
    return res.send(`\uFEFF${csv}`);
  } catch (error) {
    console.error('CSV export failed:', error);
    return fail(res);
  }
});

app.get('/api/notifications', (_req, res) => {
  res.json({
    success: true,
    data: [
      {
        id: 1,
        title: 'Prototype data loaded',
        detail: 'Synthetic recruitment records are available.',
        time: 'Sample'
      },
      {
        id: 2,
        title: 'Demo checklist',
        detail: 'Review dashboard metrics before presenting.',
        time: 'Sample'
      }
    ]
  });
});

app.use((_req, res) => fail(res, 'Endpoint not found', 404));

app.use((error, _req, res, _next) => {
  console.error('Unhandled API error:', error);
  return fail(res, 'Internal server error', 500);
});

app.listen(PORT, () => {
  console.log(`Recruitment API listening on http://localhost:${PORT}`);
});
