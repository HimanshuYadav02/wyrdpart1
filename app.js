// Workspace · "All work" Redesign
// Answers the 3 morning questions in under 5 seconds using real data from data/.

const STATUS_LABELS = {
  todo: "To do",
  in_progress: "In progress",
  client_review: "Client review",
  blocked: "Blocked",
  done: "Done",
};

const PRIORITY_RANK = { urgent: 0, high: 1, normal: 2, low: 3 };
const STATUS_RANK = { blocked: 0, in_progress: 1, todo: 2, client_review: 3, done: 4 };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const SHOOT_TYPES = new Set(["Shoot Prep", "Storyboard", "Script"]);
const DELIVERY_TYPES = new Set(["Final Delivery"]);

const OVERLOAD_COPIES = 5;
const INITIAL_GROUP_LIMIT = 20;

const state = {
  today: "",
  rawItems: [],
  items: [],
  peopleMap: new Map(),
  peopleList: [],
  clientsList: [],
  dataMode: "normal", // normal | empty | overloaded
  viewMode: "grouped", // grouped | table
  nav: "all", // all | shoots | post | deliveries | client:<name> | owner:<initials>
  chip: "all",
  search: "",
  client: "",
  owner: "",
  priority: "",
  type: "",
  sortBy: "urgency",
  collapsedGroups: new Set(["done"]),
  groupLimits: new Map(),
  selectedId: null,
};

function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

function parseIso(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function addDaysIso(iso, days) {
  const dt = parseIso(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function diffDays(fromIso, toIso) {
  return Math.round((parseIso(toIso) - parseIso(fromIso)) / 86400000);
}

function formatDueShort(iso) {
  const [, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

function formatDueFull(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

function isOverdue(item) {
  return item.status !== "done" && item.due < state.today;
}

function isDueToday(item) {
  return item.status !== "done" && item.due === state.today;
}

function isBlocked(item) {
  return item.status === "blocked";
}

function isAttention(item) {
  return item.status !== "done" && (isOverdue(item) || isBlocked(item) || item.priority === "urgent" || isDueToday(item));
}

function getRelativeDue(item) {
  if (item.status === "done") return { label: "Done", cls: "due-done" };
  const days = diffDays(state.today, item.due);
  if (days < 0) return { label: `${Math.abs(days)}d overdue`, cls: "due-overdue" };
  if (days === 0) return { label: "Due today", cls: "due-today" };
  if (days <= 2) return { label: `In ${days}d`, cls: "due-soon" };
  return { label: `In ${days}d`, cls: "due-normal" };
}

function getNavCategory(item) {
  if (DELIVERY_TYPES.has(item.type)) return "deliveries";
  if (SHOOT_TYPES.has(item.type)) return "shoots";
  return "post";
}

function generateItemsForMode(mode) {
  if (mode === "empty") return [];
  if (mode === "normal") return state.rawItems.map((it) => ({ ...it, owners: [...it.owners] }));

  // Overloaded: deterministic 5x expansion with realistic IDs and slightly shifted dates
  const expanded = [];
  const batchLabels = ["", "Phase 2 · ", "Cutdown · ", "Regional · ", "Localization · "];
  for (let copy = 0; copy < OVERLOAD_COPIES; copy++) {
    for (const item of state.rawItems) {
      const num = Number(item.id.split("-")[1] || 100) + copy * 100;
      const offset = copy === 0 ? 0 : (copy % 2 === 0 ? copy * 2 : -copy);
      expanded.push({
        ...item,
        id: `WRD-${num}`,
        title: `${batchLabels[copy]}${item.title}`,
        due: addDaysIso(item.due, offset),
        owners: [...item.owners],
      });
    }
  }
  return expanded;
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const label = document.getElementById("theme-label");
  if (label) label.textContent = theme === "dark" ? "Light" : "Dark";
  localStorage.setItem("wyrd-theme", theme);
}

function initTheme() {
  const saved = localStorage.getItem("wyrd-theme");
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(saved || (prefersDark ? "dark" : "light"));
}

function matchesSearch(item, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  const ownerNames = item.owners
    .map((init) => `${init} ${state.peopleMap.get(init)?.name || ""}`)
    .join(" ");
  return (
    item.id.toLowerCase().includes(q) ||
    item.title.toLowerCase().includes(q) ||
    item.client.toLowerCase().includes(q) ||
    item.brand.toLowerCase().includes(q) ||
    item.type.toLowerCase().includes(q) ||
    STATUS_LABELS[item.status].toLowerCase().includes(q) ||
    ownerNames.toLowerCase().includes(q)
  );
}

function getBaseScopedItems() {
  return state.items.filter((item) => {
    if (state.nav === "shoots" && getNavCategory(item) !== "shoots") return false;
    if (state.nav === "post" && getNavCategory(item) !== "post") return false;
    if (state.nav === "deliveries" && getNavCategory(item) !== "deliveries") return false;
    if (state.nav.startsWith("client:") && item.client !== state.nav.slice(7)) return false;
    if (state.nav.startsWith("owner:") && !item.owners.includes(state.nav.slice(6))) return false;
    return true;
  });
}

function getFilteredItems() {
  const scoped = getBaseScopedItems();
  const filtered = scoped.filter((item) => {
    if (state.client && item.client !== state.client) return false;
    if (state.owner && !item.owners.includes(state.owner)) return false;
    if (state.priority && item.priority !== state.priority) return false;
    if (state.type && item.type !== state.type) return false;
    if (!matchesSearch(item, state.search.trim())) return false;

    switch (state.chip) {
      case "attention": return isAttention(item);
      case "overdue": return isOverdue(item);
      case "blocked": return isBlocked(item);
      case "client_review": return item.status === "client_review";
      case "due_today": return isDueToday(item);
      case "active": return item.status !== "done";
      case "done": return item.status === "done";
      default: return true;
    }
  });

  return sortItems(filtered, state.sortBy);
}

function sortItems(list, sortBy) {
  const copy = [...list];
  copy.sort((a, b) => {
    if (sortBy === "due_asc") return a.due.localeCompare(b.due) || a.id.localeCompare(b.id);
    if (sortBy === "due_desc") return b.due.localeCompare(a.due) || a.id.localeCompare(b.id);
    if (sortBy === "priority") return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.due.localeCompare(b.due);
    if (sortBy === "client") return a.client.localeCompare(b.client) || a.due.localeCompare(b.due);
    if (sortBy === "id") return a.id.localeCompare(b.id);

    // Default: urgency first
    const score = (it) => {
      if (it.status === "done") return 50;
      if (isOverdue(it) && isBlocked(it)) return 0;
      if (isOverdue(it)) return 1;
      if (isBlocked(it)) return 2;
      if (isDueToday(it)) return 3;
      if (it.priority === "urgent") return 4;
      if (it.status === "client_review") return 6;
      return 10 + STATUS_RANK[it.status];
    };
    return score(a) - score(b) || a.due.localeCompare(b.due) || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  });
  return copy;
}

function hasActiveFilters() {
  return Boolean(
    state.search.trim() ||
    state.client ||
    state.owner ||
    state.priority ||
    state.type ||
    state.chip !== "all" ||
    state.nav !== "all"
  );
}

function populateDropdowns() {
  const clients = [...new Set(state.rawItems.map((i) => i.client))].sort();
  const types = [...new Set(state.rawItems.map((i) => i.type))].sort();

  const clientSel = document.getElementById("filter-client");
  clientSel.innerHTML = `<option value="">All clients</option>` +
    clients.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");

  const ownerSel = document.getElementById("filter-owner");
  ownerSel.innerHTML = `<option value="">All owners</option>` +
    state.peopleList.map((p) => `<option value="${escapeHtml(p.initials)}">${escapeHtml(p.name)} (${escapeHtml(p.initials)})</option>`).join("");

  const typeSel = document.getElementById("filter-type");
  typeSel.innerHTML = `<option value="">All types</option>` +
    types.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("");
}

function renderSidebar() {
  const items = state.items;
  const countEl = (id, n) => { const el = document.getElementById(id); if (el) el.textContent = n; };
  countEl("nav-count-all", items.length);
  countEl("nav-count-shoots", items.filter((i) => getNavCategory(i) === "shoots").length);
  countEl("nav-count-post", items.filter((i) => getNavCategory(i) === "post").length);
  countEl("nav-count-deliveries", items.filter((i) => getNavCategory(i) === "deliveries").length);

  document.querySelectorAll(".nav-link[data-nav]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.nav === state.nav);
  });

  // Clients
  const clientNames = state.clientsList.length
    ? state.clientsList.map((c) => c.name)
    : [...new Set(state.rawItems.map((i) => i.client))];

  document.getElementById("client-links").innerHTML = clientNames.map((name) => {
    const clientItems = items.filter((i) => i.client === name);
    const risk = clientItems.filter((i) => isOverdue(i) || isBlocked(i)).length;
    const active = state.nav === `client:${name}` ? "is-active" : "";
    return `
      <button class="nav-link ${active}" data-nav="client:${escapeHtml(name)}" type="button">
        <span class="nav-link-left"><span class="nav-link-text">${escapeHtml(name)}</span></span>
        <span class="nav-badges">
          ${risk > 0 ? `<span class="nav-risk" title="${risk} overdue or blocked">${risk}</span>` : ""}
          <span class="nav-count">${clientItems.length}</span>
        </span>
      </button>`;
  }).join("");

  // Team workload
  document.getElementById("people-links").innerHTML = state.peopleList.map((p) => {
    const open = items.filter((i) => i.status !== "done" && i.owners.includes(p.initials)).length;
    const risk = items.filter((i) => (isOverdue(i) || isBlocked(i)) && i.owners.includes(p.initials)).length;
    const active = state.nav === `owner:${p.initials}` ? "is-active" : "";
    return `
      <button class="nav-link ${active}" data-nav="owner:${escapeHtml(p.initials)}" type="button" title="${escapeHtml(p.role)}">
        <span class="nav-link-left">
          <span class="avatar-mini">${escapeHtml(p.initials)}</span>
          <span class="nav-link-text">${escapeHtml(p.name)}</span>
        </span>
        <span class="nav-badges">
          ${risk > 0 ? `<span class="nav-risk" title="${risk} overdue or blocked">${risk}</span>` : ""}
          <span class="nav-count">${open}</span>
        </span>
      </button>`;
  }).join("");

  // Rebind dynamic nav buttons
  document.querySelectorAll("#client-links .nav-link, #people-links .nav-link").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.nav = btn.dataset.nav;
      state.groupLimits.clear();
      closeMobileSidebar();
      render();
    });
  });
}

function renderHeaderAndKpis() {
  const scoped = getBaseScopedItems();
  const titleEl = document.getElementById("page-title");
  const eyebrowEl = document.getElementById("page-eyebrow");
  const subtitleEl = document.getElementById("subtitle");

  let heading = "All work";
  let eyebrow = "Production · All work";
  if (state.nav === "shoots") { heading = "Shoots"; eyebrow = "Production · Pre-production"; }
  else if (state.nav === "post") { heading = "Post"; eyebrow = "Production · Post-production"; }
  else if (state.nav === "deliveries") { heading = "Deliveries"; eyebrow = "Production · Final Delivery"; }
  else if (state.nav.startsWith("client:")) {
    heading = state.nav.slice(7);
    const brands = state.clientsList.find((c) => c.name === heading)?.brands || [];
    eyebrow = brands.length ? `Client · ${brands.join(", ")}` : "Client";
  } else if (state.nav.startsWith("owner:")) {
    const p = state.peopleMap.get(state.nav.slice(6));
    heading = p ? p.name : state.nav.slice(6);
    eyebrow = p ? `Workload · ${p.role}` : "Team workload";
  }

  titleEl.textContent = heading;
  eyebrowEl.textContent = eyebrow;

  const overdueCount = scoped.filter(isOverdue).length;
  const blockedCount = scoped.filter(isBlocked).length;
  const todayCount = scoped.filter(isDueToday).length;
  const reviewCount = scoped.filter((i) => i.status === "client_review").length;
  const urgentCount = scoped.filter((i) => i.status !== "done" && i.priority === "urgent").length;
  const doneCount = scoped.filter((i) => i.status === "done").length;

  const activeClients = new Set(scoped.map((i) => i.client)).size;
  if (state.dataMode === "empty") {
    subtitleEl.textContent = "No jobs loaded — showing empty workspace state";
  } else if (state.dataMode === "overloaded") {
    subtitleEl.textContent = `${scoped.length} items (5× stress test) across ${activeClients} client${activeClients === 1 ? "" : "s"} · ${overdueCount} overdue, ${blockedCount} blocked`;
  } else {
    subtitleEl.textContent = `${scoped.length} items across ${activeClients} client${activeClients === 1 ? "" : "s"} · ${overdueCount} overdue, ${blockedCount} blocked`;
  }

  document.getElementById("kpi-overdue").textContent = overdueCount;
  document.getElementById("kpi-blocked").textContent = blockedCount;
  document.getElementById("kpi-today").textContent = todayCount;
  document.getElementById("kpi-review").textContent = reviewCount;
  document.getElementById("kpi-urgent").textContent = urgentCount;
  document.getElementById("kpi-done").textContent = doneCount;
  document.getElementById("kpi-done-sub").textContent = `Of ${scoped.length} total`;

  document.querySelectorAll(".kpi-card").forEach((card) => {
    card.classList.toggle("is-selected", state.chip === card.dataset.kpi);
  });
}

function renderAvatars(owners) {
  return `<div class="avatar-stack">${owners.map((init) => {
    const p = state.peopleMap.get(init);
    const title = p ? `${p.name} — ${p.role}` : init;
    return `<span class="avatar-chip" title="${escapeHtml(title)}">${escapeHtml(init)}</span>`;
  }).join("")}</div>`;
}

function renderJobRow(item) {
  const rel = getRelativeDue(item);
  const rowCls = [
    "job-row",
    item.status === "done" ? "is-done" : "",
    isOverdue(item) ? "is-overdue" : "",
    isBlocked(item) ? "is-blocked" : "",
    isDueToday(item) ? "is-due-today" : "",
  ].filter(Boolean).join(" ");

  return `
    <div class="${rowCls}" data-id="${escapeHtml(item.id)}" role="button" tabindex="0">
      <span class="mono-id">${escapeHtml(item.id)}</span>
      <div class="job-main">
        <div class="job-title">${escapeHtml(item.title)}</div>
        <div class="job-sub">${escapeHtml(item.type)} · ${escapeHtml(item.brand)}</div>
      </div>
      <div class="job-client">
        <div class="client-name">${escapeHtml(item.client)}</div>
        <div class="brand-name-cell">${escapeHtml(item.brand)}</div>
      </div>
      <span class="status-badge status-${item.status}">${STATUS_LABELS[item.status]}</span>
      <span class="priority-badge priority-${item.priority}">${escapeHtml(item.priority)}</span>
      <div class="owners-cell">${renderAvatars(item.owners)}</div>
      <div class="due-cell ${rel.cls}">
        <span class="due-rel">${rel.label}</span>
        <span class="due-date">${formatDueShort(item.due)}</span>
      </div>
    </div>`;
}

function renderGroupedView(items) {
  const groups = [
    {
      key: "attention",
      title: "Needs attention now",
      desc: "Overdue, blocked, due today, or urgent",
      cls: "group-danger",
      items: items.filter(isAttention),
    },
    {
      key: "review",
      title: "Waiting on client",
      desc: "Client review items not currently overdue",
      cls: "group-review",
      items: items.filter((i) => !isAttention(i) && i.status === "client_review"),
    },
    {
      key: "active",
      title: "In progress & upcoming",
      desc: "On-track active production work",
      cls: "group-active",
      items: items.filter((i) => !isAttention(i) && i.status !== "client_review" && i.status !== "done"),
    },
    {
      key: "done",
      title: "Completed",
      desc: "Finished items (collapsed by default to reduce noise)",
      cls: "group-done",
      items: items.filter((i) => i.status === "done"),
    },
  ].filter((g) => g.items.length > 0);

  return groups.map((g) => {
    const collapsed = state.collapsedGroups.has(g.key);
    const limit = state.groupLimits.get(g.key) || INITIAL_GROUP_LIMIT;
    const visible = g.items.slice(0, limit);
    const remaining = g.items.length - visible.length;

    return `
      <section class="group-section ${g.cls}">
        <button type="button" class="group-header ${collapsed ? "is-collapsed" : ""}" data-group="${g.key}">
          <span class="group-title-wrap">
            <span class="group-dot" aria-hidden="true"></span>
            <span class="group-title">${g.title}</span>
            <span class="group-desc">— ${g.desc}</span>
          </span>
          <span class="group-meta">
            <span class="group-count">${g.items.length}</span>
            <svg class="chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6l4 4 4-4"/></svg>
          </span>
        </button>
        ${collapsed ? "" : `
          <div class="job-list">${visible.map(renderJobRow).join("")}</div>
          ${remaining > 0 ? `
            <div class="show-more-bar">
              <button type="button" class="show-more-btn" data-more="${g.key}">
                Show ${Math.min(remaining, 40)} more (${remaining} hidden)
              </button>
            </div>` : ""}
        `}
      </section>`;
  }).join("");
}

function renderTableView(items) {
  const limit = state.groupLimits.get("table") || 60;
  const visible = items.slice(0, limit);
  const remaining = items.length - visible.length;

  return `
    <div class="table-wrap">
      <table class="work-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Job</th>
            <th>Client / Brand</th>
            <th>Type</th>
            <th>Status</th>
            <th>Priority</th>
            <th>Owners</th>
            <th class="align-right">Due</th>
          </tr>
        </thead>
        <tbody>
          ${visible.map((item) => {
            const rel = getRelativeDue(item);
            const cls = [
              item.status === "done" ? "is-done" : "",
              isOverdue(item) ? "is-overdue" : "",
              isBlocked(item) ? "is-blocked" : "",
            ].filter(Boolean).join(" ");
            return `
              <tr class="${cls}" data-id="${escapeHtml(item.id)}">
                <td><span class="mono-id">${escapeHtml(item.id)}</span></td>
                <td><div class="job-title">${escapeHtml(item.title)}</div></td>
                <td>
                  <div class="client-name">${escapeHtml(item.client)}</div>
                  <div class="brand-name-cell">${escapeHtml(item.brand)}</div>
                </td>
                <td>${escapeHtml(item.type)}</td>
                <td><span class="status-badge status-${item.status}">${STATUS_LABELS[item.status]}</span></td>
                <td><span class="priority-badge priority-${item.priority}">${escapeHtml(item.priority)}</span></td>
                <td>${renderAvatars(item.owners)}</td>
                <td class="align-right">
                  <div class="due-cell ${rel.cls}">
                    <span class="due-rel">${rel.label}</span>
                    <span class="due-date">${formatDueShort(item.due)}</span>
                  </div>
                </td>
              </tr>`;
          }).join("")}
        </tbody>
      </table>
      ${remaining > 0 ? `
        <div class="show-more-bar">
          <button type="button" class="show-more-btn" data-more="table">
            Show ${Math.min(remaining, 60)} more (${remaining} hidden)
          </button>
        </div>` : ""}
    </div>`;
}

function renderEmptyState(isDataEmpty) {
  return `
    <div class="empty-state">
      <div class="empty-icon" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 15h6"/></svg>
      </div>
      <h2 class="empty-title">${isDataEmpty ? "No work items yet" : "No matching jobs"}</h2>
      <p class="empty-desc">
        ${isDataEmpty
          ? "This workspace has no active or completed jobs right now. Switch back to Normal or 5× Load in the top bar to inspect live data."
          : "Try clearing one or more filters, or searching with a broader term."}
      </p>
      <button type="button" class="btn-primary" id="empty-reset-btn">
        ${isDataEmpty ? "Load normal data" : "Clear all filters"}
      </button>
    </div>`;
}

function openDrawer(id) {
  const item = state.items.find((i) => i.id === id);
  if (!item) return;
  state.selectedId = id;
  const rel = getRelativeDue(item);

  document.getElementById("drawer-id").textContent = item.id;
  document.getElementById("drawer-overdue-pill").innerHTML = isOverdue(item)
    ? `<span class="status-badge status-blocked">${rel.label}</span>`
    : `<span class="priority-badge priority-${item.priority}">${escapeHtml(item.priority)}</span>`;

  const ownersHtml = item.owners.map((init) => {
    const p = state.peopleMap.get(init);
    return `
      <div class="owner-row">
        <span class="avatar-chip" style="margin-left:0">${escapeHtml(init)}</span>
        <div>
          <div class="owner-name">${escapeHtml(p ? p.name : init)}</div>
          <div class="owner-role">${escapeHtml(p ? p.role : "Team member")}</div>
        </div>
      </div>`;
  }).join("");

  const statusBtns = Object.entries(STATUS_LABELS).map(([key, label]) => `
    <button type="button" class="status-action-btn ${item.status === key ? "is-current" : ""}" data-set-status="${key}">
      ${label}
    </button>`).join("");

  document.getElementById("drawer-body").innerHTML = `
    <h2 class="drawer-title">${escapeHtml(item.title)}</h2>
    <div class="detail-grid">
      <div class="detail-item">
        <span class="detail-label">Client</span>
        <span class="detail-val">${escapeHtml(item.client)}</span>
      </div>
      <div class="detail-item">
        <span class="detail-label">Brand</span>
        <span class="detail-val">${escapeHtml(item.brand)}</span>
      </div>
      <div class="detail-item">
        <span class="detail-label">Work type</span>
        <span class="detail-val">${escapeHtml(item.type)}</span>
      </div>
      <div class="detail-item">
        <span class="detail-label">Due date</span>
        <span class="detail-val ${rel.cls}">${formatDueFull(item.due)} (${rel.label})</span>
      </div>
      <div class="detail-item">
        <span class="detail-label">Status</span>
        <span class="status-badge status-${item.status}">${STATUS_LABELS[item.status]}</span>
      </div>
      <div class="detail-item">
        <span class="detail-label">Priority</span>
        <span class="priority-badge priority-${item.priority}">${escapeHtml(item.priority)}</span>
      </div>
    </div>

    <div class="drawer-section">
      <h3>Assigned team</h3>
      <div class="owner-list">${ownersHtml}</div>
    </div>

    <div class="drawer-section">
      <h3>Quick status update</h3>
      <div class="status-actions">${statusBtns}</div>
      <p class="drawer-note">Updates apply live in this session so you can test triage & KPI counts instantly.</p>
    </div>`;

  document.querySelectorAll("[data-set-status]").forEach((btn) => {
    btn.addEventListener("click", () => {
      item.status = btn.dataset.setStatus;
      render();
      openDrawer(item.id);
    });
  });

  document.getElementById("detail-drawer").classList.add("is-open");
  document.getElementById("detail-drawer").setAttribute("aria-hidden", "false");
  document.getElementById("drawer-backdrop").classList.add("is-open");
}

function closeDrawer() {
  state.selectedId = null;
  document.getElementById("detail-drawer").classList.remove("is-open");
  document.getElementById("detail-drawer").setAttribute("aria-hidden", "true");
  document.getElementById("drawer-backdrop").classList.remove("is-open");
}

function closeMobileSidebar() {
  document.getElementById("sidebar").classList.remove("is-open");
  document.getElementById("sidebar-backdrop").classList.remove("is-open");
}

function resetFilters() {
  state.search = "";
  state.client = "";
  state.owner = "";
  state.priority = "";
  state.type = "";
  state.chip = "all";
  state.nav = "all";
  document.getElementById("search-input").value = "";
  document.getElementById("filter-client").value = "";
  document.getElementById("filter-owner").value = "";
  document.getElementById("filter-priority").value = "";
  document.getElementById("filter-type").value = "";
  state.groupLimits.clear();
  render();
}

function render() {
  renderSidebar();
  renderHeaderAndKpis();

  const items = getFilteredItems();
  const clearBtn = document.getElementById("clear-filters");
  clearBtn.hidden = !hasActiveFilters();

  document.querySelectorAll(".chip").forEach((c) => {
    c.classList.toggle("is-active", c.dataset.chip === state.chip);
  });

  const metaEl = document.getElementById("result-meta");
  metaEl.textContent = state.dataMode === "empty"
    ? ""
    : `Showing ${items.length} of ${state.items.length} jobs`;

  const content = document.getElementById("content-area");
  if (state.dataMode === "empty") {
    content.innerHTML = renderEmptyState(true);
    document.getElementById("empty-reset-btn").addEventListener("click", () => {
      state.dataMode = "normal";
      state.items = generateItemsForMode("normal");
      syncModeButtons();
      render();
    });
    return;
  }

  if (items.length === 0) {
    content.innerHTML = renderEmptyState(false);
    document.getElementById("empty-reset-btn").addEventListener("click", resetFilters);
    return;
  }

  content.innerHTML = state.viewMode === "grouped"
    ? renderGroupedView(items)
    : renderTableView(items);

  // Bind group toggles
  content.querySelectorAll("[data-group]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const k = btn.dataset.group;
      if (state.collapsedGroups.has(k)) state.collapsedGroups.delete(k);
      else state.collapsedGroups.add(k);
      render();
    });
  });

  // Bind show-more buttons
  content.querySelectorAll("[data-more]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const k = btn.dataset.more;
      const prev = state.groupLimits.get(k) || (k === "table" ? 60 : INITIAL_GROUP_LIMIT);
      state.groupLimits.set(k, prev + (k === "table" ? 60 : 40));
      render();
    });
  });

  // Bind row clicks & keyboard Enter
  content.querySelectorAll("[data-id]").forEach((row) => {
    row.addEventListener("click", () => openDrawer(row.dataset.id));
    row.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openDrawer(row.dataset.id);
      }
    });
  });
}

function syncModeButtons() {
  document.querySelectorAll(".seg-btn[data-state]").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.state === state.dataMode);
  });
}

function bindEvents() {
  // Static sidebar nav
  document.querySelectorAll(".nav-link[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.nav = btn.dataset.nav;
      state.groupLimits.clear();
      closeMobileSidebar();
      render();
    });
  });

  document.getElementById("brand-home").addEventListener("click", (e) => {
    e.preventDefault();
    resetFilters();
    closeMobileSidebar();
  });

  // Theme toggle
  document.getElementById("theme-toggle").addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(current === "dark" ? "light" : "dark");
  });

  // Data state switcher
  document.querySelectorAll(".seg-btn[data-state]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.dataMode = btn.dataset.state;
      state.items = generateItemsForMode(state.dataMode);
      state.groupLimits.clear();
      syncModeButtons();
      render();
    });
  });

  // View mode switcher
  document.querySelectorAll(".view-btn[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.viewMode = btn.dataset.view;
      document.querySelectorAll(".view-btn[data-view]").forEach((b) => b.classList.toggle("is-active", b === btn));
      render();
    });
  });

  // KPI cards act as quick toggle filters
  document.querySelectorAll(".kpi-card[data-kpi]").forEach((card) => {
    card.addEventListener("click", () => {
      const k = card.dataset.kpi;
      if (k === "urgent") {
        state.priority = state.priority === "urgent" ? "" : "urgent";
        document.getElementById("filter-priority").value = state.priority;
      } else {
        state.chip = state.chip === k ? "all" : k;
      }
      if (k === "done" && state.chip === "done") state.collapsedGroups.delete("done");
      render();
    });
  });

  // Quick chips
  document.querySelectorAll(".chip[data-chip]").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.chip = chip.dataset.chip;
      if (state.chip === "done") state.collapsedGroups.delete("done");
      render();
    });
  });

  // Search & dropdowns
  document.getElementById("search-input").addEventListener("input", (e) => {
    state.search = e.target.value;
    render();
  });
  document.getElementById("filter-client").addEventListener("change", (e) => { state.client = e.target.value; render(); });
  document.getElementById("filter-owner").addEventListener("change", (e) => { state.owner = e.target.value; render(); });
  document.getElementById("filter-priority").addEventListener("change", (e) => { state.priority = e.target.value; render(); });
  document.getElementById("filter-type").addEventListener("change", (e) => { state.type = e.target.value; render(); });
  document.getElementById("sort-by").addEventListener("change", (e) => { state.sortBy = e.target.value; render(); });
  document.getElementById("clear-filters").addEventListener("click", resetFilters);

  // Drawer & mobile sidebar
  document.getElementById("drawer-close").addEventListener("click", closeDrawer);
  document.getElementById("drawer-backdrop").addEventListener("click", closeDrawer);
  document.getElementById("menu-btn").addEventListener("click", () => {
    document.getElementById("sidebar").classList.add("is-open");
    document.getElementById("sidebar-backdrop").classList.add("is-open");
  });
  document.getElementById("sidebar-close").addEventListener("click", closeMobileSidebar);
  document.getElementById("sidebar-backdrop").addEventListener("click", closeMobileSidebar);

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeDrawer();
      closeMobileSidebar();
    } else if (e.key === "/" && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "SELECT") {
      e.preventDefault();
      document.getElementById("search-input").focus();
    }
  });
}

async function main() {
  initTheme();
  bindEvents();

  try {
    const [itemsRes, metaRes] = await Promise.all([
      fetch("data/work-items.json"),
      fetch("data/people-and-clients.json"),
    ]);
    const itemsData = await itemsRes.json();
    const metaData = await metaRes.json();

    state.today = itemsData.today;
    state.rawItems = itemsData.items;
    state.peopleList = metaData.people || [];
    state.clientsList = metaData.clients || [];
    state.peopleMap = new Map(state.peopleList.map((p) => [p.initials, p]));
    state.items = generateItemsForMode("normal");

    document.getElementById("today-label").textContent = formatDueFull(state.today);
    populateDropdowns();
    render();
  } catch (err) {
    document.getElementById("content-area").innerHTML = `
      <div class="empty-state">
        <h2 class="empty-title">Could not load workspace data</h2>
        <p class="empty-desc">Serve this folder over HTTP (for example <code>python -m http.server 8000</code> or <code>npx serve .</code>) so <code>fetch()</code> can read <code>data/work-items.json</code>.</p>
      </div>`;
  }
}

main();
