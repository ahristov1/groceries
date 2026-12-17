const form = document.querySelector("#add-form");
const input = document.querySelector("#grocery-input");
const list = document.querySelector("#grocery-list");
const count = document.querySelector("#count");
const progress = document.querySelector("#progress");
const emptyState = document.querySelector("#empty-state");
const message = document.querySelector("#message");
const retry = document.querySelector("#retry");

const todoForm = document.querySelector("#todo-add-form");
const todoInput = document.querySelector("#todo-input");
const todoLocationInput = document.querySelector("#todo-location");
const todoLocationContainer = document.querySelector("#location-container");
const todoList = document.querySelector("#todo-list");
const todoCount = document.querySelector("#todo-count");
const todoProgress = document.querySelector("#todo-progress");
const todoEmptyState = document.querySelector("#todo-empty-state");
const todoMessage = document.querySelector("#todo-message");
const todoRetry = document.querySelector("#todo-retry");

let items = [];
let todos = [];
let busy = false;
let loaded = false;
let editingId = null;
let currentPage = "groceries";

const icons = {
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>',
  delete: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3"/></svg>',
  save: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>',
  cancel: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
};

async function request(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: options.body ? { "Content-Type": "application/json" } : {}
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

function makeButton(action, label) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `icon-button ${action}`;
  button.dataset.action = action;
  button.setAttribute("aria-label", label);
  button.title = label;
  button.innerHTML = icons[action];
  return button;
}

function render() {
  list.replaceChildren();
  count.textContent = `${items.length} ${items.length === 1 ? "item" : "items"}`;
  const checked = items.filter(item => item.checked).length;
  progress.textContent = items.length ? `${checked} of ${items.length} picked up` : "";
  emptyState.hidden = items.length > 0;
  for (const item of items) {
    const row = document.createElement("li");
    row.className = `grocery-item${item.checked ? " done" : ""}`;
    row.dataset.id = item.id;
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = item.checked;
    checkbox.setAttribute("aria-label", `Mark ${item.name} as ${item.checked ? "not picked up" : "picked up"}`);
    row.append(checkbox);

    if (editingId === item.id && currentPage === "groceries") {
      const edit = document.createElement("input");
      edit.className = "item-edit";
      edit.value = item.name;
      edit.maxLength = 120;
      edit.setAttribute("aria-label", "Edit grocery item");
      row.append(edit);
    } else {
      const name = document.createElement("span");
      name.className = "item-name";
      name.textContent = item.name;
      row.append(name);
    }

    const actions = document.createElement("div");
    actions.className = "item-actions";
    if (editingId === item.id && currentPage === "groceries") {
      actions.append(makeButton("save", "Save changes"), makeButton("cancel", "Cancel editing"));
    } else {
      actions.append(makeButton("edit", `Edit ${item.name}`), makeButton("delete", `Delete ${item.name}`));
    }
    row.append(actions);
    list.append(row);
  }
  setBusy(busy);
}

function renderTodos() {
  todoList.replaceChildren();
  todoCount.textContent = `${todos.length} ${todos.length === 1 ? "task" : "tasks"}`;
  const checked = todos.filter(item => item.checked).length;
  todoProgress.textContent = todos.length ? `${checked} of ${todos.length} done` : "";
  todoEmptyState.hidden = todos.length > 0;
  for (const item of todos) {
    const row = document.createElement("li");
    row.className = `todo-item${item.checked ? " done" : ""}`;
    row.dataset.id = item.id;
    
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = item.checked;
    checkbox.setAttribute("aria-label", `Mark ${item.name} as ${item.checked ? "not done" : "done"}`);
    row.append(checkbox);

    const content = document.createElement("div");
    content.className = "todo-item-content";
    
    if (editingId === item.id && currentPage === "todos") {
      const edit = document.createElement("input");
      edit.className = "item-edit";
      edit.value = item.name;
      edit.maxLength = 120;
      edit.setAttribute("aria-label", "Edit task");
      content.append(edit);
      
      const locationEdit = document.createElement("input");
      locationEdit.className = "item-edit location-edit";
      locationEdit.value = item.location || "";
      locationEdit.maxLength = 80;
      locationEdit.setAttribute("aria-label", "Edit location");
      locationEdit.placeholder = "e.g., DM, LIDL, Bank...";
      content.append(locationEdit);
    } else {
      const nameEl = document.createElement("div");
      nameEl.className = "todo-item-main";
      
      const name = document.createElement("span");
      name.className = "item-name";
      name.textContent = item.name;
      nameEl.append(name);
      content.append(nameEl);
      
      if (item.location) {
        const location = document.createElement("div");
        location.className = "todo-item-location";
        location.textContent = `📍 ${item.location}`;
        content.append(location);
      }
    }
    row.append(content);

    const actions = document.createElement("div");
    actions.className = "item-actions";
    if (editingId === item.id && currentPage === "todos") {
      actions.append(makeButton("save", "Save changes"), makeButton("cancel", "Cancel editing"));
    } else {
      actions.append(makeButton("edit", `Edit ${item.name}`), makeButton("delete", `Delete ${item.name}`));
    }
    row.append(actions);
    todoList.append(row);
  }
  setBusy(busy);
}

function setBusy(value) {
  busy = value;
  form.querySelectorAll("button, input").forEach(control => { control.disabled = value || !loaded; });
  list.querySelectorAll("button, input").forEach(control => { control.disabled = value || !loaded; });
  retry.disabled = value;
  
  todoForm.querySelectorAll("button, input").forEach(control => { control.disabled = value || !loaded; });
  todoList.querySelectorAll("button, input").forEach(control => { control.disabled = value || !loaded; });
  todoRetry.disabled = value;
}

async function perform(action, isTodo = false) {
  if (busy) return false;
  setBusy(true);
  const msg = isTodo ? todoMessage : message;
  msg.textContent = "";
  try {
    await action();
    if (isTodo) renderTodos();
    else render();
    return true;
  } catch (error) {
    loaded = false;
    msg.textContent = `${error.message || "Could not connect to the server."} Please load the list again before continuing.`;
    const retryBtn = isTodo ? todoRetry : retry;
    retryBtn.hidden = false;
    return false;
  } finally {
    setBusy(false);
  }
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const name = input.value.trim();
  if (!name) {
    message.textContent = "Please enter a grocery item.";
    input.focus();
    return;
  }
  const added = await perform(async () => {
    const item = await request("api/groceries", { method: "POST", body: JSON.stringify({ name }) });
    items.push(item);
  });
  if (added) {
    input.value = "";
    input.focus();
  }
});

list.addEventListener("change", event => {
  if (event.target.type !== "checkbox") return;
  const row = event.target.closest(".grocery-item");
  const item = items.find(entry => entry.id === row.dataset.id);
  const checked = event.target.checked;
  perform(async () => {
    const updated = await request(`api/groceries/${item.id}`, { method: "PATCH", body: JSON.stringify({ checked }) });
    Object.assign(item, updated);
  }).then(success => { if (!success) event.target.checked = item.checked; });
});

list.addEventListener("click", event => {
  const button = event.target.closest("button[data-action]");
  if (!button || busy) return;
  const row = button.closest(".grocery-item");
  const item = items.find(entry => entry.id === row.dataset.id);
  const action = button.dataset.action;
  if (action === "edit") {
    editingId = item.id;
    render();
    const edit = list.querySelector(".item-edit");
    edit.focus();
    edit.select();
  } else if (action === "cancel") {
    editingId = null;
    render();
  } else if (action === "save") {
    saveEdit(row, item);
  } else if (action === "delete") {
    perform(async () => {
      await request(`api/groceries/${item.id}`, { method: "DELETE" });
      items = items.filter(entry => entry.id !== item.id);
    });
  }
});

function saveEdit(row, item) {
  const edit = row.querySelector(".item-edit");
  const name = edit.value.trim();
  if (!name) {
    message.textContent = "Please enter a grocery item.";
    edit.focus();
    return;
  }
  perform(async () => {
    const updated = await request(`api/groceries/${item.id}`, { method: "PATCH", body: JSON.stringify({ name }) });
    Object.assign(item, updated);
    editingId = null;
  });
}

list.addEventListener("keydown", event => {
  if (!event.target.classList.contains("item-edit")) return;
  if (event.key === "Enter") {
    event.preventDefault();
    const row = event.target.closest(".grocery-item");
    saveEdit(row, items.find(item => item.id === row.dataset.id));
  } else if (event.key === "Escape") {
    editingId = null;
    render();
  }
});

// TO-DO LIST FUNCTIONALITY
todoInput.addEventListener("focus", () => {
  todoLocationContainer.hidden = false;
});

todoForm.addEventListener("submit", async event => {
  event.preventDefault();
  const name = todoInput.value.trim();
  if (!name) {
    todoMessage.textContent = "Please enter a task.";
    todoInput.focus();
    return;
  }
  const location = todoLocationInput.value.trim();
  const added = await perform(async () => {
    const item = await request("api/todos", { method: "POST", body: JSON.stringify({ name, location }) });
    todos.push(item);
  }, true);
  if (added) {
    todoInput.value = "";
    todoLocationInput.value = "";
    todoLocationContainer.hidden = true;
    todoInput.focus();
  }
});

todoList.addEventListener("change", event => {
  if (event.target.type !== "checkbox") return;
  const row = event.target.closest(".todo-item");
  const item = todos.find(entry => entry.id === row.dataset.id);
  const checked = event.target.checked;
  perform(async () => {
    const updated = await request(`api/todos/${item.id}`, { method: "PATCH", body: JSON.stringify({ checked }) });
    Object.assign(item, updated);
  }, true).then(success => { if (!success) event.target.checked = item.checked; });
});

todoList.addEventListener("click", event => {
  const button = event.target.closest("button[data-action]");
  if (!button || busy) return;
  const row = button.closest(".todo-item");
  const item = todos.find(entry => entry.id === row.dataset.id);
  const action = button.dataset.action;
  if (action === "edit") {
    editingId = item.id;
    renderTodos();
    const edit = todoList.querySelector(".item-edit");
    edit.focus();
    edit.select();
  } else if (action === "cancel") {
    editingId = null;
    renderTodos();
  } else if (action === "save") {
    saveTodoEdit(row, item);
  } else if (action === "delete") {
    perform(async () => {
      await request(`api/todos/${item.id}`, { method: "DELETE" });
      todos = todos.filter(entry => entry.id !== item.id);
    }, true);
  }
});

function saveTodoEdit(row, item) {
  const edit = row.querySelector(".item-edit");
  const locationEdit = row.querySelector(".location-edit");
  const name = edit.value.trim();
  if (!name) {
    todoMessage.textContent = "Please enter a task.";
    edit.focus();
    return;
  }
  const location = locationEdit.value.trim();
  perform(async () => {
    const updated = await request(`api/todos/${item.id}`, { method: "PATCH", body: JSON.stringify({ name, location }) });
    Object.assign(item, updated);
    editingId = null;
  }, true);
}

todoList.addEventListener("keydown", event => {
  if (!event.target.classList.contains("item-edit")) return;
  if (event.key === "Enter") {
    event.preventDefault();
    const row = event.target.closest(".todo-item");
    saveTodoEdit(row, todos.find(item => item.id === row.dataset.id));
  } else if (event.key === "Escape") {
    editingId = null;
    renderTodos();
  }
});

// PAGE NAVIGATION
document.querySelectorAll(".nav-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    const page = tab.dataset.page;
    currentPage = page;
    editingId = null;
    
    document.querySelectorAll(".nav-tab").forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    
    document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
    document.getElementById(`${page}-page`).classList.add("active");
    
    if (page === "groceries") {
      render();
    } else {
      renderTodos();
    }
  });
});

async function loadLists() {
  await perform(async () => {
    items = await request("api/groceries");
    loaded = true;
    editingId = null;
    retry.hidden = true;
  });
  
  await perform(async () => {
    todos = await request("api/todos");
    loaded = true;
    editingId = null;
    todoRetry.hidden = true;
  }, true);
}

retry.addEventListener("click", () => {
  perform(async () => {
    items = await request("api/groceries");
    loaded = true;
    editingId = null;
    retry.hidden = true;
  });
});

todoRetry.addEventListener("click", () => {
  perform(async () => {
    todos = await request("api/todos");
    loaded = true;
    editingId = null;
    todoRetry.hidden = true;
  }, true);
});

loadLists();
