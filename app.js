const form = document.querySelector("#add-form");
const input = document.querySelector("#grocery-input");
const list = document.querySelector("#grocery-list");
const count = document.querySelector("#count");
const progress = document.querySelector("#progress");
const emptyState = document.querySelector("#empty-state");
const message = document.querySelector("#message");
const retry = document.querySelector("#retry");
let items = [];
let busy = false;
let loaded = false;
let editingId = null;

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

    if (editingId === item.id) {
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
    if (editingId === item.id) {
      actions.append(makeButton("save", "Save changes"), makeButton("cancel", "Cancel editing"));
    } else {
      actions.append(makeButton("edit", `Edit ${item.name}`), makeButton("delete", `Delete ${item.name}`));
    }
    row.append(actions);
    list.append(row);
  }
  setBusy(busy);
}

function setBusy(value) {
  busy = value;
  form.querySelectorAll("button, input").forEach(control => { control.disabled = value || !loaded; });
  list.querySelectorAll("button, input").forEach(control => { control.disabled = value || !loaded; });
  retry.disabled = value;
}

async function perform(action) {
  if (busy) return false;
  setBusy(true);
  message.textContent = "";
  try {
    await action();
    render();
    return true;
  } catch (error) {
    loaded = false;
    message.textContent = `${error.message || "Could not connect to the server."} Please load the list again before continuing.`;
    retry.hidden = false;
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

function loadList() {
  perform(async () => {
    items = await request("api/groceries");
    loaded = true;
    editingId = null;
    retry.hidden = true;
  });
}

retry.addEventListener("click", loadList);
loadList();
