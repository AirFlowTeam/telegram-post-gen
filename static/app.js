// State
const state = {
  currentStep: 1,
  context: "",
  examples: "",
  style: "разговорный",
  length: "средний",
  needResearch: false,
  useEmoji: false,
  useFormatting: false,
  quickMode: false,
  questions: [],
  answers: [],
  research: "",
  hooks: [],
  selectedHook: "",
  post: "",
};

// Helpers

function showLoader(text = "Генерирую...") {
  document.getElementById("loaderText").textContent = text;
  const loader = document.getElementById("loader");
  loader.classList.remove("hidden");
  setTimeout(() => loader.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
}

function hideLoader() {
  document.getElementById("loader").classList.add("hidden");
}

function showStep(n) {
  state.currentStep = n;
  for (let i = 1; i <= 4; i++) {
    document.getElementById(`step${i}`).classList.add("hidden");
  }
  document.getElementById(`step${n}`).classList.remove("hidden");
  updateProgress(n);
  document.getElementById("tool").scrollIntoView({ behavior: "smooth" });
}

function updateProgress(currentStep) {
  const steps = document.querySelectorAll(".progress-step");
  const lines = document.querySelectorAll(".progress-line");

  steps.forEach((el, i) => {
    const stepNum = i + 1;
    el.classList.remove("active", "done");
    if (stepNum < currentStep) el.classList.add("done");
    else if (stepNum === currentStep) el.classList.add("active");
  });

  lines.forEach((el, i) => {
    el.classList.remove("done");
    if (i + 1 < currentStep) el.classList.add("done");
  });
}

function setButtonLoading(btnId, loading) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.disabled = loading;
}

function updateLoaderText(text) {
  document.getElementById("loaderText").textContent = text;
}

function showError(id, msg) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
}

function clearError(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add("hidden");
  el.textContent = "";
}

async function fetchJSON(url, body, timeoutMs = 60000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(await res.text());
    return await res.json();
  } catch (e) {
    clearTimeout(timer);
    if (e.name === "AbortError") throw new Error("Сервер не отвечает — попробуй ещё раз");
    throw e;
  }
}

async function streamFetch(url, body, onPhase, onChunk, timeoutMs = 120000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    if (e.name === "AbortError") throw new Error("Сервер не отвечает — попробуй ещё раз");
    throw e;
  }
  if (!res.ok) { clearTimeout(timer); throw new Error(await res.text()); }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        if (msg.type === "phase") onPhase(msg.label);
        else if (msg.type === "chunk") onChunk(msg.content);
      }
    }
  } catch (e) {
    if (e.name === "AbortError") throw new Error("Сервер не отвечает — попробуй ещё раз");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// LOCALSTORAGE AUTOSAVE

const SAVE_KEY = "tg_pg_state";

function saveState() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch (_) {}
}

function restoreRadio(name, value) {
  const input = document.querySelector(`input[name="${name}"][value="${value}"]`);
  if (!input) return;
  input.checked = true;
  document.querySelectorAll(`input[name="${name}"]`).forEach((inp) => {
    inp.closest(".radio-option")?.classList.remove("active");
  });
  input.closest(".radio-option")?.classList.add("active");
}

function loadState() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(SAVE_KEY));
  } catch (_) {}
  if (!saved || !saved.currentStep) return;

  Object.assign(state, saved);

  document.getElementById("context").value = state.context || "";
  document.getElementById("examples").value = state.examples || "";
  restoreRadio("style", state.style);
  restoreRadio("length", state.length);
  restoreRadio("research", state.needResearch ? "yes" : "no");
  restoreRadio("emoji", state.useEmoji ? "yes" : "no");
  restoreRadio("formatting", state.useFormatting ? "yes" : "no");
  restoreRadio("mode", state.quickMode ? "quick" : "standard");

  if (state.currentStep >= 2 && state.questions.length) {
    renderQuestions(state.questions);
    state.questions.forEach((_, i) => {
      const el = document.getElementById(`answer${i}`);
      if (el && state.answers[i]) el.value = state.answers[i];
    });
  }

  if (state.currentStep >= 3 && state.hooks.length) {
    renderHooks(state.hooks);
    if (state.selectedHook) {
      document.querySelectorAll(".hook-option").forEach((el) => {
        if (el.textContent === state.selectedHook) {
          el.classList.add("selected");
          document.getElementById("hookEditInput").value = state.selectedHook;
          document.getElementById("hookEditBlock").classList.remove("hidden");
          document.getElementById("btnGenerate").classList.remove("hidden");
        }
      });
    }
  }

  if (state.currentStep >= 4 && state.post) {
    document.getElementById("postOutput").textContent = state.post;
    updateCharCount();
    if (state.research) {
      document.getElementById("sourcesContent").innerHTML = renderSources(state.research);
      document.getElementById("sourcesBlock").classList.remove("hidden");
    }
  }

  if (state.currentStep > 1) showStep(state.currentStep);
}

function updateCharCount() {
  const text = document.getElementById("postOutput").textContent;
  const el = document.getElementById("charCount");
  if (!el) return;
  el.textContent = text.length ? `${text.length} символов` : "";
}

function goBack(fromStep) {
  if (fromStep === 2) {
    setButtonLoading("btnStart", false);
    showStep(1);
  } else if (fromStep === 3) {
    if (state.quickMode) {
      setButtonLoading("btnStart", false);
      showStep(1);
    } else {
      setButtonLoading("btnHooks", false);
      showStep(2);
    }
  } else if (fromStep === 4) {
    setButtonLoading("btnGenerate", false);
    showStep(3);
  }
}

// Radio groups interactivity
document.addEventListener("DOMContentLoaded", () => {
  loadState();

  document.querySelectorAll(".radio-group").forEach((group) => {
    group.querySelectorAll(".radio-option").forEach((opt) => {
      opt.addEventListener("click", () => {
        group.querySelectorAll(".radio-option").forEach((o) => o.classList.remove("active"));
        opt.classList.add("active");
        opt.querySelector("input").checked = true;
      });
    });
  });
});

// STEP 1 → STEP 2

async function startFlow() {
  clearError("errorStep1");

  const context = document.getElementById("context").value.trim();
  if (!context) {
    showError("errorStep1", "Опиши тему поста");
    return;
  }

  state.context = context;
  state.examples = document.getElementById("examples").value.trim();
  state.style = document.querySelector('input[name="style"]:checked').value;
  state.length = document.querySelector('input[name="length"]:checked').value;
  state.needResearch = document.querySelector('input[name="research"]:checked').value === "yes";
  state.useEmoji = document.querySelector('input[name="emoji"]:checked').value === "yes";
  state.useFormatting = document.querySelector('input[name="formatting"]:checked').value === "yes";
  state.quickMode = document.querySelector('input[name="mode"]:checked').value === "quick";

  setButtonLoading("btnStart", true);

  if (state.quickMode) {
    state.questions = [];
    state.answers = [];
    showLoader(state.needResearch ? "Ищу источники и готовлю варианты хука..." : "Готовлю варианты хука...");

    try {
      const data = await fetchJSON("/api/hooks", {
        context: state.context,
        style: state.style,
        length: state.length,
        answers: "",
        need_research: state.needResearch,
        examples: state.examples,
      }, 90000);
      state.hooks = data.hooks;
      state.research = data.research || "";

      renderHooks(state.hooks);
      hideLoader();
      showStep(3);
      saveState();
    } catch (e) {
      hideLoader();
      setButtonLoading("btnStart", false);
      showError("errorStep1", "Ошибка: " + e.message);
    }
  } else {
    showLoader("Формулирую вопросы...");

    try {
      const data = await fetchJSON("/api/start", {
        context: state.context,
        style: state.style,
        length: state.length,
        examples: state.examples,
      }, 60000);
      state.questions = data.questions;

      renderQuestions(state.questions);
      hideLoader();
      showStep(2);
      saveState();
    } catch (e) {
      hideLoader();
      setButtonLoading("btnStart", false);
      showError("errorStep1", "Ошибка: " + e.message);
    }
  }
}

function renderQuestions(questions) {
  const container = document.getElementById("questionsContainer");
  container.innerHTML = "";
  questions.forEach((q, i) => {
    container.innerHTML += `
      <div class="question-item">
        <p>${q}</p>
        <textarea id="answer${i}" rows="2" placeholder="Твой ответ..."></textarea>
      </div>
    `;
  });
}

// STEP 2 → STEP 3

async function getHooks() {
  clearError("errorStep2");

  const answers = state.questions.map((_, i) => {
    const el = document.getElementById(`answer${i}`);
    return el ? el.value.trim() : "";
  });
  state.answers = answers;
  const answersText = state.questions.map((q, i) => `${q}\n${answers[i]}`).join("\n\n");

  showLoader(state.needResearch ? "Ищу источники и готовлю варианты хука..." : "Готовлю варианты хука...");
  setButtonLoading("btnHooks", true);

  try {
    const data = await fetchJSON("/api/hooks", {
      context: state.context,
      style: state.style,
      length: state.length,
      answers: answersText,
      need_research: state.needResearch,
      examples: state.examples,
    }, 90000);
    state.hooks = data.hooks;
    state.research = data.research || "";

    renderHooks(state.hooks);
    hideLoader();
    showStep(3);
    saveState();
  } catch (e) {
    hideLoader();
    setButtonLoading("btnHooks", false);
    showError("errorStep2", "Ошибка: " + e.message);
  }
}

function renderHooks(hooks) {
  const container = document.getElementById("hooksContainer");
  container.innerHTML = "";
  hooks.forEach((hook, i) => {
    const el = document.createElement("div");
    el.className = "hook-option";
    el.textContent = hook;
    el.addEventListener("click", () => {
      document.querySelectorAll(".hook-option").forEach((h) => h.classList.remove("selected"));
      el.classList.add("selected");
      state.selectedHook = hook;
      document.getElementById("hookEditInput").value = hook;
      document.getElementById("hookEditBlock").classList.remove("hidden");
      document.getElementById("btnGenerate").classList.remove("hidden");
    });
    container.appendChild(el);
  });
}

async function regenerateHooks() {
  const answersText = state.questions.map((q, i) => `${q}\n${state.answers[i]}`).join("\n\n");

  showLoader("Генерирую новые варианты...");
  setButtonLoading("btnRegenHooks", true);
  state.selectedHook = "";
  document.getElementById("btnGenerate").classList.add("hidden");
  document.getElementById("hookEditBlock").classList.add("hidden");

  try {
    const data = await fetchJSON("/api/hooks", {
      context: state.context,
      style: state.style,
      length: state.length,
      answers: answersText,
      need_research: false,
      provided_research: state.research,
    }, 60000);
    state.hooks = data.hooks;

    renderHooks(state.hooks);
    hideLoader();
    setButtonLoading("btnRegenHooks", false);
  } catch (e) {
    hideLoader();
    setButtonLoading("btnRegenHooks", false);
    showError("errorStep3", "Ошибка: " + e.message);
  }
}

// STEP 3 → STEP 4

async function generatePost() {
  if (!state.selectedHook) return;
  clearError("errorStep3");

  const editedHook = document.getElementById("hookEditInput").value.trim();
  if (editedHook) state.selectedHook = editedHook;

  const answersText = state.questions.map((q, i) => `${q}\n${state.answers[i]}`).join("\n\n");
  const postOutput = document.getElementById("postOutput");

  showLoader("Пишу черновик...");
  setButtonLoading("btnGenerate", true);
  postOutput.textContent = "";
  updateCharCount();
  showStep(4);

  let currentText = "";

  try {
    await streamFetch(
      "/api/generate",
      {
        context: state.context,
        style: state.style,
        length: state.length,
        answers: answersText,
        hook: state.selectedHook,
        research: state.research,
        use_emoji: state.useEmoji,
        use_formatting: state.useFormatting,
        examples: state.examples,
      },
      (label) => {
        updateLoaderText(label);
        if (label.includes("Полирую") || label.includes("Подгоняю")) {
          currentText = "";
          postOutput.textContent = "";
          updateCharCount();
        }
      },
      (chunk) => {
        currentText += chunk;
        postOutput.textContent = currentText;
        updateCharCount();
      }
    );

    state.post = currentText;
    saveState();

    if (state.research) {
      document.getElementById("sourcesContent").innerHTML = renderSources(state.research);
      document.getElementById("sourcesBlock").classList.remove("hidden");
    }

    hideLoader();
  } catch (e) {
    hideLoader();
    setButtonLoading("btnGenerate", false);
    showError("errorStep3", "Ошибка: " + e.message);
  }
}

// REFINE

async function refinePost() {
  clearError("errorStep4");

  const instruction = document.getElementById("refineInput").value.trim();
  if (!instruction) {
    showError("errorStep4", "Напиши, что нужно исправить");
    return;
  }

  const postOutput = document.getElementById("postOutput");

  showLoader("Правлю пост...");
  setButtonLoading("btnRefine", true);
  postOutput.textContent = "";
  updateCharCount();

  let currentText = "";

  try {
    await streamFetch(
      "/api/refine",
      { post: state.post, instruction },
      (label) => updateLoaderText(label),
      (chunk) => {
        currentText += chunk;
        postOutput.textContent = currentText;
        updateCharCount();
      }
    );

    state.post = currentText;
    saveState();
    document.getElementById("refineInput").value = "";
    hideLoader();
    setButtonLoading("btnRefine", false);
  } catch (e) {
    hideLoader();
    setButtonLoading("btnRefine", false);
    showError("errorStep4", "Ошибка: " + e.message);
  }
}

// SOURCES

function renderSources(text) {
  // Convert markdown links [text](url) to <a> tags, then wrap lines in <p>
  return text
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const linked = line.replace(
        /\[([^\]]+)\]\((https?:\/\/[^\)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener">$1</a>'
      );
      return `<p>${linked}</p>`;
    })
    .join("");
}

// COPY

function copyPost() {
  navigator.clipboard.writeText(state.post).then(() => {
    const btn = document.querySelector(".btn-secondary");
    btn.textContent = "Скопировано!";
    setTimeout(() => (btn.textContent = "Копировать"), 2000);
  });
}

// RESET

function resetFlow() {
  localStorage.removeItem(SAVE_KEY);
  Object.assign(state, {
    currentStep: 1, context: "", examples: "", style: "разговорный", length: "средний",
    needResearch: false, useEmoji: false, useFormatting: false, quickMode: false, questions: [], answers: [], research: "",
    hooks: [], selectedHook: "", post: "",
  });
  document.getElementById("context").value = "";
  document.getElementById("examples").value = "";
  document.getElementById("refineInput").value = "";
  document.getElementById("sourcesBlock").classList.add("hidden");
  document.getElementById("btnGenerate").classList.add("hidden");
  document.getElementById("hookEditBlock").classList.add("hidden");
  document.getElementById("hookEditInput").value = "";
  document.querySelectorAll(".radio-option").forEach((o) => o.classList.remove("active"));
  document.querySelectorAll('input[name="style"][value="разговорный"]')[0]?.closest(".radio-option")?.classList.add("active");
  document.querySelectorAll('input[name="length"][value="средний"]')[0]?.closest(".radio-option")?.classList.add("active");
  document.querySelectorAll('input[name="research"][value="no"]')[0]?.closest(".radio-option")?.classList.add("active");
  document.querySelectorAll('input[name="emoji"][value="no"]')[0]?.closest(".radio-option")?.classList.add("active");
  document.querySelectorAll('input[name="formatting"][value="no"]')[0]?.closest(".radio-option")?.classList.add("active");
  document.querySelectorAll('input[name="mode"][value="standard"]')[0]?.closest(".radio-option")?.classList.add("active");
  showStep(1);
}
