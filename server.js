const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const DB_PATH = path.join(ROOT, "projecthub.sqlite");
const db = new DatabaseSync(DB_PATH);

const TASK_STATUSES = new Set(["todo", "in_progress", "done"]);

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('Admin', 'Member')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS project_members (
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (project_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
    due_date TEXT,
    created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization"
  });
  res.end(body);
}

function fail(res, status, message) {
  sendJson(res, status, { error: message });
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";

    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error("Request body is too large"));
        req.destroy();
      }
    });

    req.on("end", () => {
      if (!raw) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Body must be valid JSON"));
      }
    });

    req.on("error", reject);
  });
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const passwordHash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, passwordHash };
}

function verifyPassword(password, user) {
  const { passwordHash } = hashPassword(password, user.salt);
  const actual = Buffer.from(passwordHash, "hex");
  const expected = Buffer.from(user.password_hash, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function createToken(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions (token, user_id) VALUES (?, ?)").run(token, userId);
  return token;
}

function publicUser(user) {
  return {
    id: Number(user.id),
    name: user.name,
    role: user.role
  };
}

function getAuthUser(req) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return null;

  const user = db.prepare(`
    SELECT users.id, users.name, users.email, users.role
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token = ?
  `).get(token);

  return user || null;
}

function requireAuth(req, res) {
  const user = getAuthUser(req);
  if (!user) {
    fail(res, 401, "Authentication required");
    return null;
  }
  return user;
}

function requireAdmin(req, res) {
  const user = requireAuth(req, res);
  if (!user) return null;
  if (user.role !== "Admin") {
    fail(res, 403, "Admin access required");
    return null;
  }
  return user;
}

function getProjects() {
  return db.prepare(`
    SELECT
      projects.id,
      projects.name,
      projects.description,
      projects.owner_id AS ownerId,
      users.name AS ownerName,
      projects.created_at AS createdAt,
      COUNT(project_members.user_id) AS memberCount
    FROM projects
    JOIN users ON users.id = projects.owner_id
    LEFT JOIN project_members ON project_members.project_id = projects.id
    GROUP BY projects.id
    ORDER BY projects.created_at DESC, projects.id DESC
  `).all().map((project) => ({
    ...project,
    id: Number(project.id),
    ownerId: Number(project.ownerId),
    memberCount: Number(project.memberCount)
  }));
}

function getTasks() {
  return db.prepare(`
    SELECT
      tasks.id,
      tasks.project_id AS projectId,
      projects.name AS projectName,
      tasks.title,
      tasks.description,
      tasks.assigned_to AS assignedTo,
      assigned.name AS assignedName,
      tasks.status,
      tasks.due_date AS dueDate,
      tasks.created_by AS createdBy,
      creator.name AS createdByName,
      tasks.created_at AS createdAt
    FROM tasks
    JOIN projects ON projects.id = tasks.project_id
    JOIN users AS creator ON creator.id = tasks.created_by
    LEFT JOIN users AS assigned ON assigned.id = tasks.assigned_to
    ORDER BY tasks.created_at DESC, tasks.id DESC
  `).all().map((task) => ({
    ...task,
    id: Number(task.id),
    projectId: Number(task.projectId),
    assignedTo: task.assignedTo === null ? null : Number(task.assignedTo),
    createdBy: Number(task.createdBy)
  }));
}

async function handleApi(req, res) {
  const requestUrl = new URL(req.url, "http://localhost");
  const method = req.method || "GET";
  const pathname = requestUrl.pathname;

  if (method === "OPTIONS") {
    return sendJson(res, 200, { ok: true });
  }

  try {
    if (method === "GET" && pathname === "/api/health") {
      return sendJson(res, 200, { status: "OK" });
    }

    if (method === "POST" && pathname === "/api/auth/signup") {
      const body = await parseBody(req);
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (!name || !email || !password) return fail(res, 400, "All fields required");
      if (password.length < 8) return fail(res, 400, "Password must be at least 8 characters");

      const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
      if (existing) return fail(res, 400, "User already exists");

      const count = Number(db.prepare("SELECT COUNT(*) AS count FROM users").get().count);
      const role = count === 0 ? "Admin" : "Member";
      const { salt, passwordHash } = hashPassword(password);

      const result = db.prepare(`
        INSERT INTO users (name, email, password_hash, salt, role)
        VALUES (?, ?, ?, ?, ?)
      `).run(name, email, passwordHash, salt, role);

      const id = Number(result.lastInsertRowid);
      const token = createToken(id);

      return sendJson(res, 201, {
        token,
        user: { id, name, role }
      });
    }

    if (method === "POST" && pathname === "/api/auth/login") {
      const body = await parseBody(req);
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);

      if (!user || !verifyPassword(password, user)) {
        return fail(res, 400, "Invalid credentials");
      }

      const token = createToken(user.id);

      return sendJson(res, 200, {
        token,
        user: publicUser(user)
      });
    }

    if (method === "GET" && pathname === "/api/me") {
      const user = requireAuth(req, res);
      if (!user) return;
      return sendJson(res, 200, { user: publicUser(user) });
    }

    if (method === "GET" && pathname === "/api/users") {
      const user = requireAuth(req, res);
      if (!user) return;

      const users = db.prepare(`
        SELECT id, name, role
        FROM users
        ORDER BY name COLLATE NOCASE ASC
      `).all().map(publicUser);

      return sendJson(res, 200, { users });
    }

    if (method === "GET" && pathname === "/api/projects") {
      const user = requireAuth(req, res);
      if (!user) return;
      return sendJson(res, 200, { projects: getProjects() });
    }

    if (method === "POST" && pathname === "/api/projects") {
      const user = requireAdmin(req, res);
      if (!user) return;

      const body = await parseBody(req);
      const name = String(body.name || "").trim();
      const description = String(body.description || "").trim();

      if (!name) return fail(res, 400, "Project name required");

      const result = db.prepare(`
        INSERT INTO projects (name, description, owner_id)
        VALUES (?, ?, ?)
      `).run(name, description, user.id);

      db.prepare(`
        INSERT OR IGNORE INTO project_members (project_id, user_id)
        VALUES (?, ?)
      `).run(result.lastInsertRowid, user.id);

      return sendJson(res, 201, { project: getProjects().find((project) => project.id === Number(result.lastInsertRowid)) });
    }

    if (method === "GET" && pathname === "/api/tasks") {
      const user = requireAuth(req, res);
      if (!user) return;
      return sendJson(res, 200, { tasks: getTasks() });
    }

    if (method === "POST" && pathname === "/api/tasks") {
      const user = requireAdmin(req, res);
      if (!user) return;

      const body = await parseBody(req);
      const projectId = Number(body.projectId);
      const title = String(body.title || "").trim();
      const description = String(body.description || "").trim();
      const assignedTo = body.assignedTo ? Number(body.assignedTo) : null;
      const dueDate = body.dueDate ? String(body.dueDate) : null;

      if (!projectId || !title) return fail(res, 400, "Project and task title required");

      const project = db.prepare("SELECT id FROM projects WHERE id = ?").get(projectId);
      if (!project) return fail(res, 404, "Project not found");

      if (assignedTo) {
        const assignedUser = db.prepare("SELECT id FROM users WHERE id = ?").get(assignedTo);
        if (!assignedUser) return fail(res, 404, "Assigned user not found");
      }

      const result = db.prepare(`
        INSERT INTO tasks (project_id, title, description, assigned_to, due_date, created_by)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(projectId, title, description, assignedTo, dueDate, user.id);

      return sendJson(res, 201, { task: getTasks().find((task) => task.id === Number(result.lastInsertRowid)) });
    }

    const taskStatusMatch = pathname.match(/^\/api\/tasks\/(\d+)\/status$/);
    if (method === "PATCH" && taskStatusMatch) {
      const user = requireAuth(req, res);
      if (!user) return;

      const taskId = Number(taskStatusMatch[1]);
      const body = await parseBody(req);
      const status = String(body.status || "");

      if (!TASK_STATUSES.has(status)) return fail(res, 400, "Invalid task status");

      const task = db.prepare("SELECT id, assigned_to AS assignedTo FROM tasks WHERE id = ?").get(taskId);
      if (!task) return fail(res, 404, "Task not found");
      if (user.role !== "Admin" && Number(task.assignedTo) !== Number(user.id)) {
        return fail(res, 403, "Not allowed");
      }

      db.prepare("UPDATE tasks SET status = ? WHERE id = ?").run(status, taskId);
      return sendJson(res, 200, { task: getTasks().find((row) => row.id === taskId) });
    }

    if (method === "POST" && pathname === "/api/project-members") {
      const user = requireAdmin(req, res);
      if (!user) return;

      const body = await parseBody(req);
      const projectId = Number(body.projectId);
      const userId = Number(body.userId);

      if (!projectId || !userId) return fail(res, 400, "Project and user required");

      const project = db.prepare("SELECT id FROM projects WHERE id = ?").get(projectId);
      if (!project) return fail(res, 404, "Project not found");

      const member = db.prepare("SELECT id FROM users WHERE id = ?").get(userId);
      if (!member) return fail(res, 404, "User not found");

      db.prepare(`
        INSERT OR IGNORE INTO project_members (project_id, user_id)
        VALUES (?, ?)
      `).run(projectId, userId);

      return sendJson(res, 200, { ok: true });
    }

    return fail(res, 404, "Not found");
  } catch (err) {
    console.error(err);
    return fail(res, err.message === "Body must be valid JSON" ? 400 : 500, err.message || "Server error");
  }
}

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js") return "text/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".svg") return "image/svg+xml";
  return "application/octet-stream";
}

function sendStatic(req, res) {
  const requestPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const safePath = requestPath === "/" ? "/index.html" : requestPath;
  const filePath = path.normalize(path.join(PUBLIC_DIR, safePath));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    res.writeHead(200, { "Content-Type": contentType(filePath) });
    res.end(content);
  });
}

const server = http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) {
    handleApi(req, res);
    return;
  }

  sendStatic(req, res);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
