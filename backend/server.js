const fs = require("fs/promises");
const path = require("path");
const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");
require("dotenv").config();

const PORT = Number(process.env.APP_PORT || 3002);
// The user explicitly requested to switch to this Neon DB string:
const DATABASE_URL = process.env.DATABASE_URL || "postgresql://neondb_owner:npg_XAiZW5IeQ1vh@ep-proud-dawn-aphdgejk-pooler.c-7.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

let pool;

function firstLastFromFullName(fullName = "") {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { firstName: "Unknown", lastName: "User" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "User" };
  return {
    firstName: parts.slice(0, -1).join(" "),
    lastName: parts[parts.length - 1],
  };
}

async function getOrCreateDepartmentId(name) {
  if (!name) return null;
  const trimmed = String(name).trim();
  if (!trimmed) return null;
  await pool.query(
    "INSERT INTO departments (name) VALUES ($1) ON CONFLICT (name) DO NOTHING",
    [trimmed]
  );
  const { rows } = await pool.query("SELECT id FROM departments WHERE name = $1 LIMIT 1", [
    trimmed,
  ]);
  return rows.length ? rows[0].id : null;
}

async function getOrCreateEmployeeByName(fullName, departmentName) {
  const { firstName, lastName } = firstLastFromFullName(fullName);
  const { rows: existing } = await pool.query(
    `SELECT e.id
     FROM employees e
     WHERE e.first_name = $1 AND e.last_name = $2
     LIMIT 1`,
    [firstName, lastName]
  );
  if (existing.length) return existing[0].id;

  const departmentId = await getOrCreateDepartmentId(departmentName);
  const email = `${firstName}.${lastName}.${Date.now()}@local.sirh`
    .toLowerCase()
    .replace(/\s+/g, "");
  const { rows: result } = await pool.query(
    `INSERT INTO employees
      (first_name, last_name, email, department_id, position_title, contract_type, status, hire_date, base_salary)
     VALUES ($1, $2, $3, $4, 'Employee', 'Permanent', 'Active', CURRENT_DATE, 0)
     RETURNING id`,
    [firstName, lastName, email, departmentId]
  );
  return result[0].id;
}

function todayDateIso() {
  return new Date().toISOString().slice(0, 10);
}

async function bootstrapDatabase() {
  pool = new Pool({
    connectionString: DATABASE_URL,
    max: 10,
  });

  const sqlFile = path.join(__dirname, "database", "sirhdb.sql");
  const sql = await fs.readFile(sqlFile, "utf8");
  // In pg, running multiple statements in one query without parameters works
  await pool.query(sql);
}

async function start() {
  await bootstrapDatabase();

  const app = express();
  app.use(cors());
  app.use(express.json());

  const frontendDir = path.join(__dirname, "..", "frontend");
  app.use(express.static(frontendDir));

  app.get("/api/health", async (_req, res) => {
    try {
      await pool.query("SELECT 1");
      res.json({ status: "ok", apiVersion: "db-pg-v3" });
    } catch (error) {
      res.status(500).json({ status: "error", message: error.message });
    }
  });

  app.post("/api/login", async (req, res) => {
    try {
      const { email } = req.body;
      if (!email) return res.status(400).json({ message: "Email required" });
      
      const { rows: userRows } = await pool.query("SELECT * FROM users WHERE email = $1 LIMIT 1", [email]);
      if (userRows.length > 0) {
        return res.json({ 
          ok: true, 
          user: { name: userRows[0].full_name, role: userRows[0].role, email: userRows[0].email }
        });
      }

      const { rows: empRows } = await pool.query("SELECT * FROM employees WHERE email = $1 LIMIT 1", [email]);
      if (empRows.length > 0) {
        return res.json({ 
          ok: true, 
          user: { name: empRows[0].first_name + ' ' + empRows[0].last_name, role: 'employee', email: empRows[0].email }
        });
      }

      res.status(401).json({ message: "Utilisateur non trouvé" });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });


  app.get("/api/employees", async (_req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT e.id, e.first_name, e.last_name, e.email, e.position_title, e.status,
                d.name AS department
         FROM employees e
         LEFT JOIN departments d ON d.id = e.department_id
         ORDER BY e.id DESC`
      );
      res.json(rows);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/departments", async (_req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT d.id, d.name, d.manager_name, d.created_at,
                COUNT(e.id) AS employees_count
         FROM departments d
         LEFT JOIN employees e ON e.department_id = d.id
         GROUP BY d.id, d.name, d.manager_name, d.created_at
         ORDER BY d.id DESC`
      );
      res.json(rows);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/attendance", async (req, res) => {
    try {
      const date = req.query.date || todayDateIso();
      const { rows } = await pool.query(
        `SELECT ar.id, ar.attendance_date, ar.check_in, ar.check_out, ar.status,
                e.id AS employee_id,
                e.first_name || ' ' || e.last_name AS employee_name,
                d.name AS department
         FROM attendance_records ar
         JOIN employees e ON e.id = ar.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE ar.attendance_date = $1
         ORDER BY ar.id DESC`,
        [date]
      );
      res.json(
        rows.map((r) => ({
          id: r.id,
          employeeId: r.employee_id,
          date: r.attendance_date,
          checkIn: r.check_in ? String(r.check_in).slice(0, 5) : "-",
          checkOut: r.check_out ? String(r.check_out).slice(0, 5) : "-",
          status: r.status,
          name: r.employee_name,
          department: r.department || "N/A",
        }))
      );
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/attendance/:employeeId/history", async (req, res) => {
    try {
      const employeeId = Number(req.params.employeeId);
      if (!employeeId) return res.status(400).json({ message: "valid employeeId required" });
      const { rows } = await pool.query(
        `SELECT attendance_date, check_in, check_out, status
         FROM attendance_records
         WHERE employee_id = $1
         ORDER BY attendance_date DESC
         LIMIT 30`,
        [employeeId]
      );
      res.json(
        rows.map((r) => ({
          date: r.attendance_date,
          checkIn: r.check_in ? String(r.check_in).slice(0, 5) : "-",
          checkOut: r.check_out ? String(r.check_out).slice(0, 5) : "-",
          status: r.status,
        }))
      );
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/attendance/weekly-overview", async (_req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT to_char(attendance_date, 'Day') AS day_name,
                SUM(CASE WHEN status IN ('Present','Late','Remote') THEN 1 ELSE 0 END) AS presentish,
                COUNT(*) AS total
         FROM attendance_records
         WHERE attendance_date >= CURRENT_DATE - INTERVAL '7 days'
         GROUP BY attendance_date
         ORDER BY attendance_date ASC`
      );
      const dayMap = { 
        "Monday   ": "Mon", "Tuesday  ": "Tue", "Wednesday": "Wed", 
        "Thursday ": "Thu", "Friday   ": "Fri", "Saturday ": "Sat", "Sunday   ": "Sun" 
      };
      const payload = rows
        .map((r) => ({
          label: dayMap[r.day_name] || String(r.day_name || "").trim().slice(0, 3),
          value: Number(r.total) ? Math.round((Number(r.presentish) / Number(r.total)) * 100) : 0,
        }))
        .slice(-5);
      res.json(payload);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/attendance/check-in", async (req, res) => {
    try {
      const { employeeName, department, status } = req.body || {};
      const employeeId = await getOrCreateEmployeeByName(employeeName || "Mohamed Alami", department || "HR");
      const date = todayDateIso();
      await pool.query(
        `INSERT INTO attendance_records (employee_id, attendance_date, check_in, status)
         VALUES ($1, $2, CURRENT_TIME, $3)
         ON CONFLICT (employee_id, attendance_date) DO UPDATE SET
           check_in = COALESCE(attendance_records.check_in, EXCLUDED.check_in),
           status = EXCLUDED.status`,
        [employeeId, date, status || "Present"]
      );
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/attendance/check-out", async (req, res) => {
    try {
      const { employeeName, department } = req.body || {};
      const employeeId = await getOrCreateEmployeeByName(employeeName || "Mohamed Alami", department || "HR");
      const date = todayDateIso();
      await pool.query(
        `INSERT INTO attendance_records (employee_id, attendance_date, check_out, status)
         VALUES ($1, $2, CURRENT_TIME, 'Present')
         ON CONFLICT (employee_id, attendance_date) DO UPDATE SET check_out = EXCLUDED.check_out`,
        [employeeId, date]
      );
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/leave-requests", async (_req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT lr.id,
                e.first_name || ' ' || e.last_name AS employee_name,
                d.name AS department,
                lr.leave_type,
                lr.start_date,
                lr.end_date,
                lr.duration_days,
                lr.status,
                lr.reason,
                lr.approval_note,
                lr.attachment_name
         FROM leave_requests lr
         JOIN employees e ON e.id = lr.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         ORDER BY lr.id DESC`
      );
      res.json(rows);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/employees", async (req, res) => {
    try {
      const {
        firstName,
        lastName,
        email,
        phone,
        department,
        position,
        salary,
        hireDate,
        contractType,
        status,
      } = req.body || {};

      if (!firstName || !lastName || !email) {
        return res.status(400).json({ message: "firstName, lastName and email are required" });
      }

      const departmentId = await getOrCreateDepartmentId(department);
      const { rows: result } = await pool.query(
        `INSERT INTO employees
          (first_name, last_name, email, phone, department_id, position_title, contract_type, status, hire_date, base_salary)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (email) DO UPDATE SET
           phone = EXCLUDED.phone,
           department_id = EXCLUDED.department_id,
           position_title = EXCLUDED.position_title,
           contract_type = EXCLUDED.contract_type,
           status = EXCLUDED.status,
           hire_date = EXCLUDED.hire_date,
           base_salary = EXCLUDED.base_salary
         RETURNING id`,
        [
          firstName,
          lastName,
          email,
          phone || null,
          departmentId,
          position || null,
          contractType || "Permanent",
          status || "Active",
          hireDate || null,
          Number(salary || 0),
        ]
      );
      res.json({ ok: true, id: result[0].id });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/departments", async (req, res) => {
    try {
      const { name, managerName, description, creationDate } = req.body || {};
      if (!name) return res.status(400).json({ message: "name is required" });
      const { rows: result } = await pool.query(
        `INSERT INTO departments (name, manager_name, created_at)
         VALUES ($1, $2, COALESCE($3::timestamp, CURRENT_TIMESTAMP))
         ON CONFLICT (name) DO UPDATE SET manager_name = EXCLUDED.manager_name
         RETURNING id`,
        [name, managerName || null, creationDate || null]
      );
      await pool.query(
        `INSERT INTO system_events (event_type, payload_json)
         VALUES ('department_saved', json_build_object('name', $1::text, 'description', $2::text))`,
        [name, description || ""]
      );
      res.json({ ok: true, id: result[0].id });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/leave-requests", async (req, res) => {
    try {
      const { employeeName, department, leaveType, startDate, endDate, reason, status, attachmentName } =
        req.body || {};
      if (!employeeName || !leaveType || !startDate || !endDate) {
        return res.status(400).json({ message: "employeeName, leaveType, startDate, endDate are required" });
      }

      const employeeId = await getOrCreateEmployeeByName(employeeName, department);
      const start = new Date(startDate);
      const end = new Date(endDate);
      const durationDays = Math.max(
        1,
        Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1
      );

      const { rows: result } = await pool.query(
        `INSERT INTO leave_requests
          (employee_id, leave_type, start_date, end_date, duration_days, reason, status, attachment_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          employeeId,
          leaveType,
          startDate,
          endDate,
          durationDays,
          reason || "",
          status || "Pending",
          attachmentName || null,
        ]
      );
      res.json({ ok: true, id: result[0].id });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/leave-requests/:id/status", async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { status, note } = req.body || {};
      if (!id || !status) return res.status(400).json({ message: "id and status are required" });
      await pool.query(`UPDATE leave_requests SET status = $1, approval_note = $2 WHERE id = $3`, [
        status,
        note || null,
        id,
      ]);
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/reports", async (_req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT id, report_name, report_type, department_scope, generated_date, created_by, status
         FROM reports
         ORDER BY id DESC`
      );
      res.json(rows);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/reports", async (req, res) => {
    try {
      const { reportName, reportType, department, createdBy, status } = req.body || {};
      if (!reportName || !reportType) {
        return res.status(400).json({ message: "reportName and reportType are required" });
      }
      const { rows: result } = await pool.query(
        `INSERT INTO reports
          (report_name, report_type, department_scope, generated_date, created_by, status)
         VALUES ($1, $2, $3, CURRENT_DATE, $4, $5)
         RETURNING id`,
        [reportName, reportType, department || "All Departments", createdBy || "HR Admin", status || "Processing"]
      );
      res.json({ ok: true, id: result[0].id });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/reports/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!id) return res.status(400).json({ message: "valid id required" });
      await pool.query(`DELETE FROM reports WHERE id = $1`, [id]);
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/payroll-records", async (_req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT pr.id,
                e.first_name || ' ' || e.last_name AS employee_name,
                d.name AS department,
                e.position_title,
                e.contract_type,
                pr.payroll_month,
                pr.base_salary,
                pr.bonuses,
                pr.deductions,
                pr.net_salary,
                pr.payment_date,
                pr.payment_status
         FROM payroll_records pr
         JOIN employees e ON e.id = pr.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         ORDER BY pr.id DESC`
      );
      res.json(rows);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/payroll-batches", async (req, res) => {
    try {
      const { payrollMonth, department, employeeGroup, baseSalarySource, bonusRules, deductionRules, paymentDate } =
        req.body || {};
      if (!payrollMonth || !department || !paymentDate) {
        return res.status(400).json({ message: "payrollMonth, department, paymentDate are required" });
      }
      const { rows: result } = await pool.query(
        `INSERT INTO payroll_batches
          (payroll_month, department_scope, employee_group, base_salary_source, bonus_rules, deduction_rules, payment_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          payrollMonth,
          department,
          employeeGroup || "All",
          baseSalarySource || "Default",
          bonusRules || "",
          deductionRules || "",
          paymentDate,
        ]
      );
      await pool.query(
        `INSERT INTO payroll_records
          (employee_id, payroll_month, base_salary, bonuses, deductions, net_salary, payment_date, payment_status)
         SELECT e.id, $1, e.base_salary, 0, 0, e.base_salary, $2, 'Processing'
         FROM employees e
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE ($3 = 'All Departments' OR d.name = $3)
         ON CONFLICT (employee_id, payroll_month) DO UPDATE SET
          base_salary = EXCLUDED.base_salary,
          bonuses = EXCLUDED.bonuses,
          deductions = EXCLUDED.deductions,
          net_salary = EXCLUDED.net_salary,
          payment_date = EXCLUDED.payment_date,
          payment_status = EXCLUDED.payment_status`,
        [payrollMonth, paymentDate, department]
      );
      res.json({ ok: true, id: result[0].id });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/payroll-records/:id/status", async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { status } = req.body || {};
      if (!id || !status) return res.status(400).json({ message: "id and status are required" });
      await pool.query(`UPDATE payroll_records SET payment_status = $1 WHERE id = $2`, [status, id]);
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/settings-events", async (req, res) => {
    try {
      const limit = Math.max(1, Math.min(100, Number(req.query.limit || 10)));
      const { rows } = await pool.query(
        `SELECT event_type, payload_json, created_at
         FROM system_events
         ORDER BY id DESC
         LIMIT $1`,
        [limit]
      );
      res.json(rows);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/settings-data", async (_req, res) => {
    try {
      const { rows } = await pool.query(`SELECT setting_key, setting_value FROM system_settings`);
      const out = {};
      rows.forEach((r) => {
        try {
          out[r.setting_key] = typeof r.setting_value === 'string' ? JSON.parse(r.setting_value) : r.setting_value;
        } catch (_e) {
          out[r.setting_key] = r.setting_value;
        }
      });
      res.json(out);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/settings-data/:key", async (req, res) => {
    try {
      const key = String(req.params.key || "").trim();
      if (!key) return res.status(400).json({ message: "key required" });
      const payload = req.body || {};
      await pool.query(
        `INSERT INTO system_settings (setting_key, setting_value)
         VALUES ($1, $2)
         ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = CURRENT_TIMESTAMP`,
        [key, JSON.stringify(payload)]
      );
      await pool.query(
        `INSERT INTO system_events (event_type, payload_json)
         VALUES ('settings_saved', json_build_object('section', $1::text, 'action', 'save', 'at', CURRENT_TIMESTAMP))`,
        [key]
      );
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/settings-events", async (req, res) => {
    try {
      const { section, action } = req.body || {};
      await pool.query(
        `INSERT INTO system_events (event_type, payload_json)
         VALUES ('settings_saved', json_build_object('section', $1::text, 'action', $2::text, 'at', CURRENT_TIMESTAMP))`,
        [section || "unknown", action || "save"]
      );
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/dashboard/summary", async (_req, res) => {
    try {
      const { rows: employees } = await pool.query(`SELECT COUNT(*) AS total FROM employees`);
      const { rows: onLeave } = await pool.query(`SELECT COUNT(*) AS total FROM employees WHERE status = 'On Leave'`);
      const { rows: pendingLeaves } = await pool.query(
        `SELECT COUNT(*) AS total FROM leave_requests WHERE status = 'Pending'`
      );
      const { rows: absentToday } = await pool.query(
        `SELECT COUNT(*) AS total FROM attendance_records WHERE attendance_date = CURRENT_DATE AND status = 'Absent'`
      );
      const { rows: todayAttendance } = await pool.query(
        `SELECT
           SUM(CASE WHEN status IN ('Present','Late','Remote') THEN 1 ELSE 0 END) AS presentish,
           COUNT(*) AS total
         FROM attendance_records
         WHERE attendance_date = CURRENT_DATE`
      );
      const { rows: recentEmployees } = await pool.query(
        `SELECT e.first_name || ' ' || e.last_name AS name, d.name AS department, e.position_title
         FROM employees e
         LEFT JOIN departments d ON d.id = e.department_id
         ORDER BY e.id DESC
         LIMIT 5`
      );
      const { rows: deptRows } = await pool.query(
        `SELECT d.name, COUNT(e.id) AS total
         FROM departments d
         LEFT JOIN employees e ON e.department_id = d.id
         GROUP BY d.id, d.name
         ORDER BY total DESC`
      );
      const { rows: leaveBreakdown } = await pool.query(
        `SELECT status, COUNT(*) AS total
         FROM leave_requests
         GROUP BY status`
      );

      const attendancePercent = todayAttendance[0].total
        ? Math.round((todayAttendance[0].presentish / todayAttendance[0].total) * 100)
        : 0;

      res.json({
        cards: {
          totalEmployees: Number(employees[0].total || 0),
          employeesOnLeave: Number(onLeave[0].total || 0),
          attendanceTodayPercent: attendancePercent,
          pendingLeaveRequests: Number(pendingLeaves[0].total || 0),
        },
        today: {
          absent: Number(absentToday[0].total || 0),
          pendingLeaves: Number(pendingLeaves[0].total || 0),
          newEmployees: 1,
          meetings: 2,
        },
        recentEmployees,
        departmentDistribution: deptRows,
        leaveBreakdown,
      });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.listen(PORT, () => {
    console.log(`SIRH server running on http://localhost:${PORT}`);
  });
}

start().catch((error) => {
  console.error(
    "Failed to start server:",
    error?.message || "(no message)",
    "code=",
    error?.code || "unknown"
  );
  process.exit(1);
});
