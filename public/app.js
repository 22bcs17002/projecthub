document.addEventListener("DOMContentLoaded", () => {
  const state = {
    token: localStorage.getItem("token") || "",
    user: JSON.parse(localStorage.getItem("user") || "null"),
    users: [],
    projects: [],
    tasks: [],
    filter: "all"
  };

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));

  const authView = $("#authView");
  const appView = $("#appView");
  const authForm = $("#authForm");
  const projectForm = $("#projectForm");
  const taskForm = $("#taskForm");
  const memberForm = $("#memberForm");
  const authMessage = $("#authMessage");
  const appMessage = $("#appMessage");

  function setMessage(element, message) {
    if (element) element.textContent = message || "";
  }

  async function api(path, options = {}) {
    const headers = {
      "Content-Type": "application/json",
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
      ...(options.headers || {})
    };

    const res = await fetch(path, {
      ...options,
      headers
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const message = data.error || "Request failed";
      console.error("API ERROR:", message, data);
      throw new Error(message);
    }

    return data;
  }

  function saveSession(token, user) {
    state.token = token;
    state.user = user;
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(user));
  }

  function clearSession() {
    state.token = "";
    state.user = null;
    localStorage.removeItem("token");
    localStorage.removeItem("user");
  }

  function showAuth() {
    authView.classList.remove("hidden");
    appView.classList.add("hidden");
  }

  function showApp() {
    authView.classList.add("hidden");
    appView.classList.remove("hidden");
    renderCurrentUser();
    renderAdminControls();
  }

  function renderCurrentUser() {
    $("#currentUser").textContent = state.user
      ? `${state.user.name} (${state.user.role})`
      : "";
  }

  function renderAdminControls() {
    const isAdmin = state.user?.role === "Admin";
    $$(".admin-only").forEach((element) => {
      element.classList.toggle("hidden", !isAdmin);
    });
  }

  function option(value, label) {
    const item = document.createElement("option");
    item.value = value;
    item.textContent = label;
    return item;
  }

  function fillProjectSelects() {
    $$("select[name=projectId]").forEach((select) => {
      const current = select.value;
      select.innerHTML = "";
      select.appendChild(option("", state.projects.length ? "Select project" : "No projects"));

      state.projects.forEach((project) => {
        select.appendChild(option(project.id, project.name));
      });

      if (state.projects.some((project) => String(project.id) === current)) {
        select.value = current;
      }
    });
  }

  function fillUserSelects() {
    const assignedSelect = taskForm?.querySelector("select[name=assignedTo]");
    if (assignedSelect) {
      const current = assignedSelect.value;
      assignedSelect.innerHTML = "";
      assignedSelect.appendChild(option("", "Unassigned"));

      state.users.forEach((user) => {
        assignedSelect.appendChild(option(user.id, `${user.name} (${user.role})`));
      });

      if (state.users.some((user) => String(user.id) === current)) {
        assignedSelect.value = current;
      }
    }

    const memberSelect = memberForm?.querySelector("select[name=userId]");
    if (memberSelect) {
      const current = memberSelect.value;
      memberSelect.innerHTML = "";
      memberSelect.appendChild(option("", state.users.length ? "Select user" : "No users"));

      state.users.forEach((user) => {
        memberSelect.appendChild(option(user.id, `${user.name} (${user.role})`));
      });

      if (state.users.some((user) => String(user.id) === current)) {
        memberSelect.value = current;
      }
    }
  }

  function renderProjects() {
    const list = $("#projectsList");
    list.innerHTML = "";

    if (!state.projects.length) {
      list.innerHTML = `<div class="item"><strong>No projects yet</strong><p>Create a project to start tracking tasks.</p></div>`;
      return;
    }

    state.projects.forEach((project) => {
      const item = document.createElement("article");
      item.className = "item";
      item.innerHTML = `
        <strong>${escapeHtml(project.name)}</strong>
        <p>${escapeHtml(project.description || "No description")}</p>
        <p>Owner: ${escapeHtml(project.ownerName || "Unknown")} · Members: ${project.memberCount || 0}</p>
      `;
      list.appendChild(item);
    });
  }

  function renderUsers() {
    const list = $("#usersList");
    list.innerHTML = "";

    if (!state.users.length) {
      list.innerHTML = `<div class="item"><strong>No users yet</strong><p>Users will appear here after signup.</p></div>`;
      return;
    }

    state.users.forEach((user) => {
      const item = document.createElement("article");
      item.className = "item";
      item.innerHTML = `
        <strong>${escapeHtml(user.name)}</strong>
        <p>${escapeHtml(user.role)}</p>
      `;
      list.appendChild(item);
    });
  }

  function renderTasks() {
    const list = $("#tasksList");
    list.innerHTML = "";

    const tasks = state.filter === "all"
      ? state.tasks
      : state.tasks.filter((task) => task.status === state.filter);

    if (!tasks.length) {
      list.innerHTML = `<div class="task-card"><h3>No tasks found</h3><p>Create a task or change the filter.</p></div>`;
      updateMetrics();
      return;
    }

    tasks.forEach((task) => {
      const card = document.createElement("article");
      card.className = "task-card";

      const canUpdate = state.user?.role === "Admin" || Number(task.assignedTo) === Number(state.user?.id);

      card.innerHTML = `
        <div>
          <span class="badge ${task.status}">${labelStatus(task.status)}</span>
          <h3>${escapeHtml(task.title)}</h3>
          <p>${escapeHtml(task.description || "No description")}</p>
        </div>
        <div class="task-meta">
          <span>${escapeHtml(task.projectName || "No project")}</span>
          <span>Assigned: ${escapeHtml(task.assignedName || "Unassigned")}</span>
          <span>Due: ${escapeHtml(task.dueDate || "No date")}</span>
        </div>
      `;

      if (canUpdate) {
        const select = document.createElement("select");
        select.value = task.status;
        select.dataset.taskId = task.id;
        select.innerHTML = `
          <option value="todo">To do</option>
          <option value="in_progress">Doing</option>
          <option value="done">Done</option>
        `;
        select.addEventListener("change", async () => {
          try {
            await api(`/api/tasks/${task.id}/status`, {
              method: "PATCH",
              body: JSON.stringify({ status: select.value })
            });
            await loadTasks();
          } catch (err) {
            alert(err.message);
            select.value = task.status;
          }
        });
        card.appendChild(select);
      }

      list.appendChild(card);
    });

    updateMetrics();
  }

  function updateMetrics() {
    $("#metricProjects").textContent = state.projects.length;
    $("#metricTasks").textContent = state.tasks.length;
    $("#metricMine").textContent = state.tasks.filter((task) => Number(task.assignedTo) === Number(state.user?.id)).length;

    const today = new Date().toISOString().slice(0, 10);
    $("#metricOverdue").textContent = state.tasks.filter((task) => {
      return task.dueDate && task.dueDate < today && task.status !== "done";
    }).length;
  }

  function renderAll() {
    renderCurrentUser();
    renderAdminControls();
    fillProjectSelects();
    fillUserSelects();
    renderProjects();
    renderUsers();
    renderTasks();
  }

  async function loadUsers() {
    const data = await api("/api/users");
    state.users = data.users || [];
    fillUserSelects();
    renderUsers();
  }

  async function loadProjects() {
    const data = await api("/api/projects");
    state.projects = data.projects || [];
    fillProjectSelects();
    renderProjects();
    updateMetrics();
  }

  async function loadTasks() {
    const data = await api("/api/tasks");
    state.tasks = data.tasks || [];
    renderTasks();
  }

  async function loadDashboard() {
    setMessage(appMessage, "");
    await loadUsers();
    await loadProjects();
    await loadTasks();
    renderAll();
  }

  function labelStatus(status) {
    if (status === "in_progress") return "Doing";
    if (status === "done") return "Done";
    return "To do";
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  $("#loginTab").addEventListener("click", () => {
    $("#loginTab").classList.add("active");
    $("#signupTab").classList.remove("active");
    $("#nameField").classList.add("hidden");
    setMessage(authMessage, "");
  });

  $("#signupTab").addEventListener("click", () => {
    $("#signupTab").classList.add("active");
    $("#loginTab").classList.remove("active");
    $("#nameField").classList.remove("hidden");
    setMessage(authMessage, "");
  });

  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    setMessage(authMessage, "");

    const isSignup = $("#signupTab").classList.contains("active");
    const payload = {
      name: authForm.elements.name?.value.trim() || "",
      email: authForm.elements.email.value.trim(),
      password: authForm.elements.password.value
    };

    try {
      const data = await api(isSignup ? "/api/auth/signup" : "/api/auth/login", {
        method: "POST",
        body: JSON.stringify(payload)
      });

      saveSession(data.token, data.user);
      showApp();
      await loadDashboard();
      authForm.reset();
    } catch (err) {
      console.error("AUTH FAILED:", err);
      setMessage(authMessage, err.message);
      alert(err.message);
    }
  });

  projectForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    try {
      await api("/api/projects", {
        method: "POST",
        body: JSON.stringify({
          name: projectForm.elements.name.value.trim(),
          description: projectForm.elements.description.value.trim()
        })
      });

      projectForm.reset();
      await loadProjects();
      await loadTasks();
    } catch (err) {
      console.error("PROJECT FAILED:", err);
      setMessage(appMessage, err.message);
      alert(err.message);
    }
  });

  taskForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    try {
      await api("/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: taskForm.elements.title.value.trim(),
          projectId: taskForm.elements.projectId.value,
          assignedTo: taskForm.elements.assignedTo.value,
          dueDate: taskForm.elements.dueDate.value,
          description: taskForm.elements.description.value.trim()
        })
      });

      taskForm.reset();
      await loadTasks();
    } catch (err) {
      console.error("TASK FAILED:", err);
      setMessage(appMessage, err.message);
      alert(err.message);
    }
  });

  memberForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    try {
      await api("/api/project-members", {
        method: "POST",
        body: JSON.stringify({
          projectId: memberForm.elements.projectId.value,
          userId: memberForm.elements.userId.value
        })
      });

      memberForm.reset();
      await loadProjects();
    } catch (err) {
      console.error("MEMBER FAILED:", err);
      setMessage(appMessage, err.message);
      alert(err.message);
    }
  });

  $$(".chip[data-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      state.filter = button.dataset.filter;
      $$(".chip[data-filter]").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      renderTasks();
    });
  });

  $("#logoutBtn").addEventListener("click", () => {
    clearSession();
    showAuth();
  });

  async function boot() {
    if (!state.token) {
      showAuth();
      return;
    }

    try {
      const data = await api("/api/me");
      state.user = data.user;
      localStorage.setItem("user", JSON.stringify(data.user));
      showApp();
      await loadDashboard();
    } catch (err) {
      console.error("BOOT FAILED:", err);
      clearSession();
      showAuth();
    }
  }

  boot();
});
