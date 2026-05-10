CREATE TABLE IF NOT EXISTS departments (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  manager_name VARCHAR(120) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  role VARCHAR(50) NOT NULL DEFAULT 'employee',
  password_hash VARCHAR(255) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS employees (
  id SERIAL PRIMARY KEY,
  first_name VARCHAR(80) NOT NULL,
  last_name VARCHAR(80) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  phone VARCHAR(40) DEFAULT NULL,
  department_id INT DEFAULT NULL,
  position_title VARCHAR(120) DEFAULT NULL,
  contract_type VARCHAR(50) DEFAULT 'Permanent',
  status VARCHAR(50) DEFAULT 'Active',
  hire_date DATE DEFAULT NULL,
  base_salary DECIMAL(12,2) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_employee_department FOREIGN KEY (department_id) REFERENCES departments(id)
);

CREATE TABLE IF NOT EXISTS attendance_records (
  id SERIAL PRIMARY KEY,
  employee_id INT NOT NULL,
  attendance_date DATE NOT NULL,
  check_in TIME DEFAULT NULL,
  check_out TIME DEFAULT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'Present',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (employee_id, attendance_date),
  CONSTRAINT fk_attendance_employee FOREIGN KEY (employee_id) REFERENCES employees(id)
);

CREATE TABLE IF NOT EXISTS leave_requests (
  id SERIAL PRIMARY KEY,
  employee_id INT NOT NULL,
  leave_type VARCHAR(100) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  duration_days INT NOT NULL DEFAULT 1,
  reason TEXT,
  status VARCHAR(50) NOT NULL DEFAULT 'Pending',
  approval_note TEXT,
  attachment_name VARCHAR(255) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_leave_employee FOREIGN KEY (employee_id) REFERENCES employees(id)
);

CREATE TABLE IF NOT EXISTS payroll_records (
  id SERIAL PRIMARY KEY,
  employee_id INT NOT NULL,
  payroll_month CHAR(7) NOT NULL,
  base_salary DECIMAL(12,2) NOT NULL DEFAULT 0,
  bonuses DECIMAL(12,2) NOT NULL DEFAULT 0,
  deductions DECIMAL(12,2) NOT NULL DEFAULT 0,
  net_salary DECIMAL(12,2) NOT NULL DEFAULT 0,
  payment_date DATE DEFAULT NULL,
  payment_status VARCHAR(50) NOT NULL DEFAULT 'Pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (employee_id, payroll_month),
  CONSTRAINT fk_payroll_employee FOREIGN KEY (employee_id) REFERENCES employees(id)
);

CREATE TABLE IF NOT EXISTS reports (
  id SERIAL PRIMARY KEY,
  report_name VARCHAR(180) NOT NULL,
  report_type VARCHAR(100) NOT NULL,
  department_scope VARCHAR(120) DEFAULT 'All Departments',
  generated_date DATE DEFAULT NULL,
  created_by VARCHAR(120) DEFAULT 'HR Admin',
  status VARCHAR(50) NOT NULL DEFAULT 'Processing',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payroll_batches (
  id SERIAL PRIMARY KEY,
  payroll_month CHAR(7) NOT NULL,
  department_scope VARCHAR(120) NOT NULL,
  employee_group VARCHAR(120) DEFAULT 'All',
  base_salary_source VARCHAR(180) DEFAULT 'Default',
  bonus_rules TEXT,
  deduction_rules TEXT,
  payment_date DATE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS system_events (
  id SERIAL PRIMARY KEY,
  event_type VARCHAR(120) NOT NULL,
  payload_json JSON,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS system_settings (
  id SERIAL PRIMARY KEY,
  setting_key VARCHAR(120) NOT NULL UNIQUE,
  setting_value JSON NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Ouchari Sud Departments
INSERT INTO departments (name) VALUES
  ('Direction Générale'),
  ('Département Administration'),
  ('Département Logistique et Magasin'),
  ('Département Maintenance et Parc Matériel'),
  ('Département Travaux / Chantier'),
  ('Département des Ressources Humaines'),
  ('Département Études Techniques'),
  ('Département Vente'),
  ('Département Comptabilité et Finance')
ON CONFLICT (name) DO NOTHING;

-- Default Admin User
INSERT INTO users (full_name, email, role) VALUES
  ('Admin Ouchari', 'admin@oucharisud.ma', 'hr_admin')
ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role;

-- Ouchari Sud Employees
-- Employée A
INSERT INTO employees (first_name, last_name, email, department_id, position_title, contract_type, status, hire_date, base_salary)
SELECT 'Employée', 'A', 'employea@oucharisud.ma', d.id, 'RESSOURCES HUMAINES', 'Permanent', 'Active', '2025-01-01', 3400.00
FROM departments d WHERE d.name='Département des Ressources Humaines'
ON CONFLICT (email) DO UPDATE SET position_title=EXCLUDED.position_title, base_salary=EXCLUDED.base_salary;

-- Employée B
INSERT INTO employees (first_name, last_name, email, department_id, position_title, contract_type, status, hire_date, base_salary)
SELECT 'Employée', 'B', 'employeb@oucharisud.ma', d.id, 'GEINIE CIVIL', 'Permanent', 'Active', '2025-01-01', 3111.39
FROM departments d WHERE d.name='Département Vente'
ON CONFLICT (email) DO UPDATE SET position_title=EXCLUDED.position_title, base_salary=EXCLUDED.base_salary;

-- Employée C
INSERT INTO employees (first_name, last_name, email, department_id, position_title, contract_type, status, hire_date, base_salary)
SELECT 'Employée', 'C', 'employec@oucharisud.ma', d.id, 'COMPTABLE', 'Permanent', 'Active', '2025-01-01', 3500.00
FROM departments d WHERE d.name='Département Comptabilité et Finance'
ON CONFLICT (email) DO UPDATE SET position_title=EXCLUDED.position_title, base_salary=EXCLUDED.base_salary;

-- Settings Configuration (JSON)
INSERT INTO system_settings (setting_key, setting_value) VALUES
  ('company_config', '{"companyName": "Ouchari Sud Travaux Divers", "currency": "DH", "language": "fr"}'),
  ('attendance_rules', '{"admin": {"checkIn": "09:30", "checkOut": "19:00", "breakStart": "13:00", "breakEnd": "15:00"}, "chantier": {"checkIn": "09:30", "checkOut": "19:00"}}'),
  ('leave_rules', '{"annual": "18 jours", "maternity": "14 semaines", "sick": "Selon certificat", "publicHolidays": "Arrêt de travail"}'),
  ('payroll_rules', '{"grouping": "Par mois", "base_salary": "Fixé selon contrat et SMIG", "additions": ["transport", "responsabilité", "logement"], "deductions": ["CNSS", "IR"], "payment_frequency": "mensuelle"}')
ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value;

INSERT INTO system_events (event_type, payload_json)
SELECT 'bootstrap', '{"message": "Initial SIRHDB bootstrap complete for Ouchari Sud"}'
WHERE NOT EXISTS (SELECT 1 FROM system_events WHERE event_type='bootstrap');
