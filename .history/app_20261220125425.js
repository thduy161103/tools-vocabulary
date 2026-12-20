const SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbyj8nCkYWSapPan7ClDXcn_9Nu6mFU4P2KYlxkP-AXuvmoieZXGO_aRG-8J0tSthoQC4w/exec";
const STORAGE_KEY = "vocabflow_db_v1";

let vocabList = [];
let currentQuiz = null;
let lastWordId = null;
let sessionStats = { correct: 0, wrong: 0, streak: 0 };

// DOM Elements
const tabButtons = document.querySelectorAll(".nav-btn");
const pages = {
  manage: document.getElementById("page-manage"),
  quiz: document.getElementById("page-quiz"),
};

const vocabForm = document.getElementById("vocabForm");
const editIdInput = document.getElementById("editId");
const foreignInput = document.getElementById("foreignInput");
const vietnameseInput = document.getElementById("vietnameseInput");
const formTitle = document.getElementById("formTitle");
const btnSubmitForm = document.getElementById("btnSubmitForm");
const btnCancelEdit = document.getElementById("btnCancelEdit");
const searchInput = document.getElementById("searchInput");
const sortSelect = document.getElementById("sortSelect");
const vocabTableBody = document.getElementById("vocabTableBody");
const emptyState = document.getElementById("emptyState");
const listCount = document.getElementById("listCount");

const statTotalWords = document.getElementById("statTotalWords");
const statTotalCorrect = document.getElementById("statTotalCorrect");
const statTotalWrong = document.getElementById("statTotalWrong");
const statAccuracy = document.getElementById("statAccuracy");

const importFileInput = document.getElementById("importFileInput");
const btnExportTxt = document.getElementById("btnExportTxt");
const btnReloadTxt = document.getElementById("btnReloadTxt");

const quizModeSelect = document.getElementById("quizModeSelect");
const quizEmptyWarning = document.getElementById("quizEmptyWarning");
const quizContent = document.getElementById("quizContent");
const quizDirectionBadge = document.getElementById("quizDirectionBadge");
const quizTypeBadge = document.getElementById("quizTypeBadge");
const wordHistoryBadge = document.getElementById("wordHistoryBadge");
const promptLabel = document.getElementById("promptLabel");
const promptWord = document.getElementById("promptWord");
const mcqArea = document.getElementById("mcqArea");
const typingArea = document.getElementById("typingArea");
const typingInput = document.getElementById("typingInput");
const btnCheckTyping = document.getElementById("btnCheckTyping");
const quizFeedback = document.getElementById("quizFeedback");
const btnNextQuestion = document.getElementById("btnNextQuestion");
const shortcutHint = document.getElementById("shortcutHint");

const sessionCorrectEl = document.getElementById("sessionCorrect");
const sessionWrongEl = document.getElementById("sessionWrong");
const sessionStreakEl = document.getElementById("sessionStreak");

const toastEl = document.getElementById("toast");

// ==================== INIT ====================
async function init() {
  bindEvents();
  // Đổi nhãn nút "Nạp gốc" thành "Đồng bộ" cho hợp ngữ cảnh Google Sheets
  if (btnReloadTxt) btnReloadTxt.textContent = "Đồng bộ";

  // 1. Nạp ngay từ localStorage để mở app không bị trắng màn hình
  const cached = localStorage.getItem(STORAGE_KEY);
  if (cached) {
    try {
      vocabList = JSON.parse(cached);
      renderManagePage();
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }

  // 2. Kéo dữ liệu mới nhất từ Google Sheets
  await fetchFromCloud(false);
}

function bindEvents() {
  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => switchPage(btn.dataset.page));
  });

  vocabForm.addEventListener("submit", handleFormSubmit);
  btnCancelEdit.addEventListener("click", resetForm);

  searchInput.addEventListener("input", renderTable);
  sortSelect.addEventListener("change", renderTable);

  importFileInput.addEventListener("change", handleImportTxt);
  btnExportTxt.addEventListener("click", handleExportTxt);
  btnReloadTxt.addEventListener("click", () => fetchFromCloud(true));

  quizModeSelect.addEventListener("change", () => {
    lastWordId = null;
    nextQuestion();
  });
  typingArea.addEventListener("submit", handleTypingSubmit);
  btnNextQuestion.addEventListener("click", nextQuestion);

  document.addEventListener("keydown", handleKeyboardShortcuts);
}

// ==================== GOOGLE SHEETS SYNC ====================
function isCloudConfigured() {
  return SCRIPT_URL && SCRIPT_URL.startsWith("https://script.google.com/");
}

function saveLocal() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(vocabList));
}

async function fetchFromCloud(showNotify = false) {
  if (!isCloudConfigured()) {
    if (showNotify) showToast("Chưa cấu hình SCRIPT_URL trong app.js");
    return;
  }

  try {
    if (showNotify) showToast("Đang đồng bộ từ Google Sheets...");
    const res = await fetch(SCRIPT_URL, { method: "GET" });
    const json = await res.json();
    if (json.ok && Array.isArray(json.data)) {
      vocabList = json.data;
      saveLocal();
      renderManagePage();
      if (showNotify) showToast(`Đã đồng bộ ${vocabList.length} từ`);
    }
  } catch (err) {
    console.error("Lỗi đồng bộ GET:", err);
    if (showNotify) showToast("Lỗi kết nối Google Sheets");
  }
}

async function pushToCloud(payload) {
  if (!isCloudConfigured()) return;
  try {
    await fetch(SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.error("Lỗi đồng bộ POST:", err);
    showToast("Lưu tạm trên máy (lỗi mạng)");
  }
}

// ==================== IMPORT / EXPORT .TXT ====================
function parseTxtToVocab(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));

  const items = [];
  lines.forEach((line, index) => {
    const parts = line.split("|").map((p) => p.trim());
    if (parts.length >= 2 && parts[0] && parts[1]) {
      items.push({
        id: `${Date.now()}_${index}`,
        foreign: parts[0],
        vietnamese: parts[1],
        correct: Math.max(0, parseInt(parts[2], 10) || 0),
        wrong: Math.max(0, parseInt(parts[3], 10) || 0),
        createdAt: Date.now() - index * 10,
      });
    }
  });
  return items;
}

function serializeVocabToTxt(list) {
  return list
    .map((item) => {
      const f = item.foreign.replace(/\|/g, "/").trim();
      const v = item.vietnamese.replace(/\|/g, "/").trim();
      return `${f}|${v}|${item.correct}|${item.wrong}`;
    })
    .join("\n");
}

function handleExportTxt() {
  const content = serializeVocabToTxt(vocabList);
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "vocab.txt";
  a.click();
  URL.revokeObjectURL(url);
  showToast("Đã xuất file vocab.txt");
}

function handleImportTxt(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (event) => {
    const imported = parseTxtToVocab(event.target.result);
    if (imported.length === 0) {
      showToast("File không đúng định dạng");
      return;
    }
    vocabList = imported;
    saveLocal();
    renderManagePage();
    showToast(`Đang đẩy ${imported.length} từ lên Google Sheets...`);
    await pushToCloud({ action: "sync_all", items: vocabList });
    showToast(`Đã nhập & đồng bộ ${imported.length} từ`);
  };
  reader.readAsText(file, "UTF-8");
  importFileInput.value = "";
}

// ==================== NAVIGATION ====================
function switchPage(pageName) {
  tabButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.page === pageName);
  });

  Object.entries(pages).forEach(([key, el]) => {
    el.classList.toggle("active", key === pageName);
  });

  window.scrollTo({ top: 0, behavior: "instant" });

  if (pageName === "manage") {
    renderManagePage();
  } else if (pageName === "quiz") {
    startQuizView();
  }
}

// ==================== PAGE 1: MANAGE VOCAB ====================
function handleFormSubmit(e) {
  e.preventDefault();
  const foreign = foreignInput.value.trim();
  const vietnamese = vietnameseInput.value.trim();
  if (!foreign || !vietnamese) return;

  const editId = editIdInput.value;
  if (editId) {
    const item = vocabList.find((w) => String(w.id) === editId);
    if (item) {
      item.foreign = foreign;
      item.vietnamese = vietnamese;
      saveLocal();
      pushToCloud({ action: "update", id: item.id, foreign, vietnamese });
      showToast("Đã cập nhật từ vựng");
    }
  } else {
    const newItem = {
      id: `${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      foreign,
      vietnamese,
      correct: 0,
      wrong: 0,
      createdAt: Date.now(),
    };
    vocabList.unshift(newItem);
    saveLocal();
    pushToCloud({ action: "add", item: newItem });
    showToast("Đã thêm & lưu lên Sheets");
  }

  resetForm();
  renderManagePage();
}

function startEdit(id) {
  const item = vocabList.find((w) => String(w.id) === String(id));
  if (!item) return;

  editIdInput.value = item.id;
  foreignInput.value = item.foreign;
  vietnameseInput.value = item.vietnamese;
  formTitle.textContent = "Chỉnh sửa từ vựng";
  btnSubmitForm.textContent = "Lưu thay đổi";
  btnCancelEdit.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
  foreignInput.focus();
}

function deleteWord(id) {
  const item = vocabList.find((w) => String(w.id) === String(id));
  if (!item) return;
  if (!confirm(`Xóa từ "${item.foreign} - ${item.vietnamese}"?`)) return;

  vocabList = vocabList.filter((w) => String(w.id) !== String(id));
  saveLocal();
  pushToCloud({ action: "delete", id });
  if (editIdInput.value === String(id)) resetForm();
  renderManagePage();
  showToast("Đã xóa từ vựng");
}

function resetForm() {
  vocabForm.reset();
  editIdInput.value = "";
  formTitle.textContent = "Thêm từ vựng mới";
  btnSubmitForm.textContent = "+ Thêm từ";
  btnCancelEdit.classList.add("hidden");
}

function renderManagePage() {
  renderStats();
  renderTable();
}

function renderStats() {
  const totalWords = vocabList.length;
  const totalCorrect = vocabList.reduce((sum, w) => sum + w.correct, 0);
  const totalWrong = vocabList.reduce((sum, w) => sum + w.wrong, 0);
  const totalAttempts = totalCorrect + totalWrong;
  const accuracy =
    totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : 0;

  statTotalWords.textContent = totalWords;
  statTotalCorrect.textContent = totalCorrect;
  statTotalWrong.textContent = totalWrong;
  statAccuracy.textContent = `${accuracy}%`;
}

function renderTable() {
  const keyword = searchInput.value.trim().toLowerCase();
  const sortBy = sortSelect.value;

  let filtered = vocabList.filter(
    (w) =>
      w.foreign.toLowerCase().includes(keyword) ||
      w.vietnamese.toLowerCase().includes(keyword),
  );

  if (sortBy === "alpha") {
    filtered.sort((a, b) => a.foreign.localeCompare(b.foreign));
  } else if (sortBy === "most-wrong") {
    filtered.sort((a, b) => b.wrong - a.wrong);
  } else if (sortBy === "most-correct") {
    filtered.sort((a, b) => b.correct - a.correct);
  } else {
    filtered.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  listCount.textContent = filtered.length;
  vocabTableBody.innerHTML = "";

  if (filtered.length === 0) {
    emptyState.classList.remove("hidden");
    return;
  }
  emptyState.classList.add("hidden");

  filtered.forEach((item, idx) => {
    const total = item.correct + item.wrong;
    const rate =
      total > 0 ? `${Math.round((item.correct / total) * 100)}%` : "—";

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="col-index">${idx + 1}</td>
      <td class="col-foreign word-foreign">${escapeHtml(item.foreign)}</td>
      <td class="col-vi">${escapeHtml(item.vietnamese)}</td>
      <td class="col-desktop-stat text-center"><span class="count-pill count-correct">${item.correct}</span></td>
      <td class="col-desktop-stat text-center"><span class="count-pill count-wrong">${item.wrong}</span></td>
      <td class="col-desktop-stat text-center"><span class="rate-text">${rate}</span></td>
      <td class="col-desktop-actions text-right">
        <div class="row-actions">
          <button class="btn btn-ghost btn-sm" data-action="edit" data-id="${item.id}">Sửa</button>
          <button class="btn btn-danger-ghost btn-sm" data-action="delete" data-id="${item.id}">Xóa</button>
        </div>
      </td>
      <td class="col-mobile-footer">
        <div class="row-actions">
          <span class="count-pill count-correct">✓ ${item.correct}</span>
          <span class="count-pill count-wrong">✕ ${item.wrong}</span>
        </div>
        <div class="row-actions">
          <button class="btn btn-outline btn-sm" data-action="edit" data-id="${item.id}">Sửa</button>
          <button class="btn btn-danger-ghost btn-sm" data-action="delete" data-id="${item.id}">Xóa</button>
        </div>
      </td>
    `;
    vocabTableBody.appendChild(tr);
  });

  vocabTableBody.querySelectorAll("button[data-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const { action, id } = btn.dataset;
      if (action === "edit") startEdit(id);
      if (action === "delete") deleteWord(id);
    });
  });
}

// ==================== PAGE 2: QUIZ ====================
function startQuizView() {
  if (vocabList.length === 0) {
    quizEmptyWarning.classList.remove("hidden");
    quizContent.classList.add("hidden");
    currentQuiz = null;
    return;
  }

  quizEmptyWarning.classList.add("hidden");
  quizContent.classList.remove("hidden");
  nextQuestion();
}

function pickRandomWord() {
  if (vocabList.length === 1) return vocabList[0];
  let candidate;
  do {
    candidate = vocabList[Math.floor(Math.random() * vocabList.length)];
  } while (candidate.id === lastWordId);
  return candidate;
}

function nextQuestion() {
  if (vocabList.length === 0) {
    startQuizView();
    return;
  }

  const word = pickRandomWord();
  lastWordId = word.id;

  const mode = quizModeSelect.value;
  let direction = mode;
  if (mode === "mixed") {
    direction = Math.random() < 0.5 ? "vi-to-foreign" : "foreign-to-vi";
  }

  const type = vocabList.length >= 4 && Math.random() < 0.5 ? "mcq" : "typing";

  let options = [];
  if (type === "mcq") {
    const distractors = shuffleArray(
      vocabList.filter((w) => w.id !== word.id),
    ).slice(0, 3);
    options = shuffleArray([word, ...distractors]).map((w) => ({
      id: w.id,
      text: direction === "vi-to-foreign" ? w.foreign : w.vietnamese,
    }));
  }

  currentQuiz = {
    word,
    direction,
    type,
    options,
    answered: false,
  };

  renderQuizQuestion();
}

function renderQuizQuestion() {
  const { word, direction, type, options } = currentQuiz;
  const isViToForeign = direction === "vi-to-foreign";

  quizDirectionBadge.textContent = isViToForeign
    ? "Tiếng Việt → Ngoại ngữ"
    : "Ngoại ngữ → Tiếng Việt";
  quizTypeBadge.textContent = type === "mcq" ? "Trắc nghiệm" : "Tự điền tay";
  wordHistoryBadge.textContent = `Đúng: ${word.correct} | Sai: ${word.wrong}`;

  promptLabel.textContent = isViToForeign
    ? "Trả lời từ ngoại ngữ tương ứng:"
    : "Trả lời nghĩa tiếng Việt tương ứng:";
  promptWord.textContent = isViToForeign ? word.vietnamese : word.foreign;

  quizFeedback.className = "feedback-box hidden";
  quizFeedback.textContent = "";
  btnNextQuestion.classList.add("hidden");

  if (type === "mcq") {
    typingArea.classList.add("hidden");
    mcqArea.classList.remove("hidden");
    shortcutHint.textContent =
      "Phím tắt: 1-4 để chọn, Enter để qua câu tiếp theo";

    mcqArea.innerHTML = "";
    options.forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mcq-option";
      btn.dataset.id = opt.id;
      btn.innerHTML = `
        <span class="mcq-key">${idx + 1}</span>
        <span>${escapeHtml(opt.text)}</span>
      `;
      btn.addEventListener("click", () => handleMcqAnswer(opt.id, btn));
      mcqArea.appendChild(btn);
    });
  } else {
    mcqArea.classList.add("hidden");
    typingArea.classList.remove("hidden");
    shortcutHint.textContent =
      "Phím tắt: Enter để kiểm tra, Enter lần nữa để qua câu tiếp theo";

    typingInput.value = "";
    typingInput.disabled = false;
    btnCheckTyping.disabled = false;
    typingInput.focus();
  }
}

function handleMcqAnswer(selectedId, clickedBtn) {
  if (!currentQuiz || currentQuiz.answered) return;
  currentQuiz.answered = true;

  const isCorrect = String(selectedId) === String(currentQuiz.word.id);
  const allBtns = mcqArea.querySelectorAll(".mcq-option");

  allBtns.forEach((btn) => {
    btn.disabled = true;
    if (String(btn.dataset.id) === String(currentQuiz.word.id)) {
      btn.classList.add("correct");
    }
  });

  if (!isCorrect) {
    clickedBtn.classList.add("wrong");
  }

  recordAnswerResult(isCorrect);
}

function handleTypingSubmit(e) {
  e.preventDefault();
  if (!currentQuiz) return;

  if (currentQuiz.answered) {
    nextQuestion();
    return;
  }

  const userInput = typingInput.value.trim();
  if (!userInput) return;

  currentQuiz.answered = true;
  typingInput.blur();
  typingInput.disabled = true;
  btnCheckTyping.disabled = true;

  const expectedRaw =
    currentQuiz.direction === "vi-to-foreign"
      ? currentQuiz.word.foreign
      : currentQuiz.word.vietnamese;

  const isCorrect = isAnswerMatch(userInput, expectedRaw);
  recordAnswerResult(isCorrect);
}

function isAnswerMatch(userInput, expectedRaw) {
  const normUser = normalizeText(userInput);
  const normFull = normalizeText(expectedRaw);
  if (normUser === normFull) return true;

  const variants = expectedRaw
    .split(/[\/,]/)
    .map((v) => normalizeText(v))
    .filter(Boolean);
  return variants.includes(normUser);
}

function normalizeText(str) {
  return str.trim().toLowerCase().replace(/\s+/g, " ");
}

function recordAnswerResult(isCorrect) {
  const targetWord = vocabList.find(
    (w) => String(w.id) === String(currentQuiz.word.id),
  );
  if (targetWord) {
    if (isCorrect) {
      targetWord.correct += 1;
    } else {
      targetWord.wrong += 1;
    }
    saveLocal();
    // Đồng bộ số lần đúng/sai lên Google Sheets chạy ngầm
    pushToCloud({
      action: "record",
      id: targetWord.id,
      correct: targetWord.correct,
      wrong: targetWord.wrong,
    });
    wordHistoryBadge.textContent = `Đúng: ${targetWord.correct} | Sai: ${targetWord.wrong}`;
  }

  if (isCorrect) {
    sessionStats.correct += 1;
    sessionStats.streak += 1;
  } else {
    sessionStats.wrong += 1;
    sessionStats.streak = 0;
  }

  sessionCorrectEl.textContent = sessionStats.correct;
  sessionWrongEl.textContent = sessionStats.wrong;
  sessionStreakEl.textContent = sessionStats.streak;

  const correctAnswer =
    currentQuiz.direction === "vi-to-foreign"
      ? currentQuiz.word.foreign
      : currentQuiz.word.vietnamese;

  quizFeedback.classList.remove("hidden", "correct", "wrong");
  if (isCorrect) {
    quizFeedback.classList.add("correct");
    quizFeedback.textContent = `Chính xác! Đáp án: ${correctAnswer}`;
  } else {
    quizFeedback.classList.add("wrong");
    quizFeedback.textContent = `Chưa đúng. Đáp án đúng là: ${correctAnswer}`;
  }

  btnNextQuestion.classList.remove("hidden");
}

function handleKeyboardShortcuts(e) {
  if (!pages.quiz.classList.contains("active") || !currentQuiz) return;

  if (e.key === "Enter" && currentQuiz.answered) {
    e.preventDefault();
    nextQuestion();
    return;
  }

  if (currentQuiz.type === "mcq" && !currentQuiz.answered) {
    const num = parseInt(e.key, 10);
    if (num >= 1 && num <= 4) {
      const btn = mcqArea.querySelectorAll(".mcq-option")[num - 1];
      if (btn) btn.click();
    }
  }
}

// ==================== HELPERS ====================
function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

let toastTimer = null;
function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add("hidden");
  }, 2200);
}

init();
