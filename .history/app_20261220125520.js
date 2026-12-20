const SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbyj8nCkYWSapPan7ClDXcn_9Nu6mFU4P2KYlxkP-AXuvmoieZXGO_aRG-8J0tSthoQC4w/exec";
const STORAGE_KEY = "vocabflow_db_v1";

let vocabList = [];
let currentQuiz = null;
let lastWordId = null;
let sessionStats = { correct: 0, wrong: 0, streak: 0 };

// State cho chế độ Fearless Draft
let fearlessQueue = [];
let fearlessTotal = 0;
let fearlessRoundStats = { correct: 0, wrong: 0 };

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
const filterHiddenSelect = document.getElementById("filterHiddenSelect");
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

const quizPlayStyleSelect = document.getElementById("quizPlayStyleSelect");
const quizModeSelect = document.getElementById("quizModeSelect");
const fearlessProgressBadge = document.getElementById("fearlessProgressBadge");
const quizEmptyWarning = document.getElementById("quizEmptyWarning");
const quizSummary = document.getElementById("quizSummary");
const summaryTotalWords = document.getElementById("summaryTotalWords");
const summaryCorrect = document.getElementById("summaryCorrect");
const summaryWrong = document.getElementById("summaryWrong");
const summaryAccuracy = document.getElementById("summaryAccuracy");
const btnRestartFearless = document.getElementById("btnRestartFearless");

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
  if (btnReloadTxt) btnReloadTxt.textContent = "Đồng bộ";

  const cached = localStorage.getItem(STORAGE_KEY);
  if (cached) {
    try {
      vocabList = JSON.parse(cached).map((w) => ({
        ...w,
        hidden: Boolean(w.hidden),
      }));
      renderManagePage();
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }

  await fetchFromCloud(false);
}

function bindEvents() {
  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => switchPage(btn.dataset.page));
  });

  vocabForm.addEventListener("submit", handleFormSubmit);
  btnCancelEdit.addEventListener("click", resetForm);

  searchInput.addEventListener("input", renderTable);
  filterHiddenSelect.addEventListener("change", renderTable);
  sortSelect.addEventListener("change", renderTable);

  importFileInput.addEventListener("change", handleImportTxt);
  btnExportTxt.addEventListener("click", handleExportTxt);
  btnReloadTxt.addEventListener("click", () => fetchFromCloud(true));

  quizPlayStyleSelect.addEventListener("change", () => {
    lastWordId = null;
    startQuizView();
  });
  quizModeSelect.addEventListener("change", () => {
    lastWordId = null;
    if (quizPlayStyleSelect.value === "fearless") {
      startQuizView();
    } else {
      nextQuestion();
    }
  });
  btnRestartFearless.addEventListener("click", () => {
    initFearlessRound();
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
      vocabList = json.data.map((w) => ({
        ...w,
        hidden: Boolean(w.hidden),
      }));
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
        hidden: parts[4] === "1" || parts[4] === "true",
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
      return `${f}|${v}|${item.correct}|${item.wrong}|${item.hidden ? 1 : 0}`;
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
      hidden: false,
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

function toggleHideWord(id) {
  const item = vocabList.find((w) => String(w.id) === String(id));
  if (!item) return;

  item.hidden = !item.hidden;
  saveLocal();
  pushToCloud({ action: "toggle_hidden", id: item.id, hidden: item.hidden });
  renderManagePage();
  showToast(
    item.hidden ? "Đã ẩn khỏi bài kiểm tra" : "Đã hiện lại khi kiểm tra",
  );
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
  const activeWords = vocabList.filter((w) => !w.hidden).length;
  const totalCorrect = vocabList.reduce((sum, w) => sum + w.correct, 0);
  const totalWrong = vocabList.reduce((sum, w) => sum + w.wrong, 0);
  const totalAttempts = totalCorrect + totalWrong;
  const accuracy =
    totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : 0;

  statTotalWords.textContent = `${activeWords}/${totalWords}`;
  statTotalCorrect.textContent = totalCorrect;
  statTotalWrong.textContent = totalWrong;
  statAccuracy.textContent = `${accuracy}%`;
}

function renderTable() {
  const keyword = searchInput.value.trim().toLowerCase();
  const filterHidden = filterHiddenSelect.value;
  const sortBy = sortSelect.value;

  let filtered = vocabList.filter((w) => {
    const matchKeyword =
      w.foreign.toLowerCase().includes(keyword) ||
      w.vietnamese.toLowerCase().includes(keyword);
    if (!matchKeyword) return false;
    if (filterHidden === "active") return !w.hidden;
    if (filterHidden === "hidden") return w.hidden;
    return true;
  });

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
    const hideLabel = item.hidden ? "Hiện" : "Ẩn";
    const hiddenBadge = item.hidden
      ? `<span class="tag-hidden">Đã ẩn</span>`
      : "";

    const tr = document.createElement("tr");
    if (item.hidden) tr.classList.add("row-hidden");

    tr.innerHTML = `
      <td class="col-index">${idx + 1}</td>
      <td class="col-foreign word-foreign">${escapeHtml(item.foreign)}${hiddenBadge}</td>
      <td class="col-vi">${escapeHtml(item.vietnamese)}</td>
      <td class="col-desktop-stat text-center"><span class="count-pill count-correct">${item.correct}</span></td>
      <td class="col-desktop-stat text-center"><span class="count-pill count-wrong">${item.wrong}</span></td>
      <td class="col-desktop-stat text-center"><span class="rate-text">${rate}</span></td>
      <td class="col-desktop-actions text-right">
        <div class="row-actions">
          <button class="btn btn-ghost btn-sm" data-action="toggle-hide" data-id="${item.id}">${hideLabel}</button>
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
          <button class="btn btn-outline btn-sm" data-action="toggle-hide" data-id="${item.id}">${hideLabel}</button>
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
      if (action === "toggle-hide") toggleHideWord(id);
      if (action === "edit") startEdit(id);
      if (action === "delete") deleteWord(id);
    });
  });
}

// ==================== PAGE 2: QUIZ ====================
function getActiveVocab() {
  return vocabList.filter((w) => !w.hidden);
}

function initFearlessRound() {
  const active = getActiveVocab();
  fearlessQueue = shuffleArray(active.map((w) => w.id));
  fearlessTotal = active.length;
  fearlessRoundStats = { correct: 0, wrong: 0 };
  updateFearlessProgressUI();
}

function updateFearlessProgressUI() {
  if (quizPlayStyleSelect.value === "fearless") {
    fearlessProgressBadge.classList.remove("hidden");
    fearlessProgressBadge.innerHTML = `Còn lại: <b>${fearlessQueue.length}/${fearlessTotal}</b>`;
  } else {
    fearlessProgressBadge.classList.add("hidden");
  }
}

function startQuizView() {
  const active = getActiveVocab();
  quizSummary.classList.add("hidden");

  if (active.length === 0) {
    quizEmptyWarning.classList.remove("hidden");
    quizContent.classList.add("hidden");
    fearlessProgressBadge.classList.add("hidden");
    currentQuiz = null;
    return;
  }

  quizEmptyWarning.classList.add("hidden");
  quizContent.classList.remove("hidden");

  if (quizPlayStyleSelect.value === "fearless") {
    // Khởi tạo lượt mới nếu hàng đợi rỗng
    if (fearlessQueue.length === 0) {
      initFearlessRound();
    } else {
      updateFearlessProgressUI();
    }
  } else {
    updateFearlessProgressUI();
  }

  nextQuestion();
}

function showFearlessSummary() {
  quizContent.classList.add("hidden");
  quizSummary.classList.remove("hidden");
  currentQuiz = null;

  const totalAttempts = fearlessRoundStats.correct + fearlessRoundStats.wrong;
  const acc =
    totalAttempts > 0
      ? Math.round((fearlessRoundStats.correct / totalAttempts) * 100)
      : 100;

  summaryTotalWords.textContent = fearlessTotal;
  summaryCorrect.textContent = fearlessRoundStats.correct;
  summaryWrong.textContent = fearlessRoundStats.wrong;
  summaryAccuracy.textContent = `${acc}%`;
  updateFearlessProgressUI();
}

function pickNextWord() {
  const active = getActiveVocab();
  if (active.length === 0) return null;

  if (quizPlayStyleSelect.value === "fearless") {
    // Lọc bỏ các từ có thể đã bị xóa hoặc bị ẩn giữa chừng
    const activeIds = new Set(active.map((w) => String(w.id)));
    fearlessQueue = fearlessQueue.filter((id) => activeIds.has(String(id)));
    updateFearlessProgressUI();

    if (fearlessQueue.length === 0) {
      return "FEARLESS_DONE";
    }

    const nextId = fearlessQueue[0];
    return active.find((w) => String(w.id) === String(nextId)) || null;
  }

  // Chế độ Ngẫu nhiên vô hạn (không lặp lại từ ngay trước đó)
  if (active.length === 1) return active[0];
  let candidate;
  do {
    candidate = active[Math.floor(Math.random() * active.length)];
  } while (String(candidate.id) === String(lastWordId));
  return candidate;
}

function nextQuestion() {
  const word = pickNextWord();

  if (word === "FEARLESS_DONE") {
    showFearlessSummary();
    return;
  }

  if (!word) {
    startQuizView();
    return;
  }

  quizSummary.classList.add("hidden");
  quizContent.classList.remove("hidden");
  lastWordId = word.id;

  const mode = quizModeSelect.value;
  let direction = mode;
  if (mode === "mixed") {
    direction = Math.random() < 0.5 ? "vi-to-foreign" : "foreign-to-vi";
  }

  // Dùng toàn bộ vocabList làm đáp án nhiễu để dù chỉ còn 1-2 từ đang học vẫn có đủ 4 đáp án MCQ
  const type = vocabList.length >= 4 && Math.random() < 0.5 ? "mcq" : "typing";

  let options = [];
  if (type === "mcq") {
    const distractors = shuffleArray(
      vocabList.filter((w) => String(w.id) !== String(word.id)),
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

    // Gợi ý ngôn ngữ cho bàn phím theo chiều đang hỏi
    typingInput.setAttribute("lang", isViToForeign ? "ko" : "vi");
    typingInput.placeholder = isViToForeign
      ? "Nhập tiếng Hàn (có hoặc không khoảng trắng đều được)..."
      : "Nhập nghĩa tiếng Việt...";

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

// Hỗ trợ bỏ qua khoảng trắng khi so sánh tiếng Hàn (Hangul)
function hasKorean(str) {
  return /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(str);
}

function stripAllSpaces(str) {
  return str.replace(/\s+/g, "");
}

function isAnswerMatch(userInput, expectedRaw) {
  const normUser = normalizeText(userInput);
  const normFull = normalizeText(expectedRaw);
  const checkKorean = hasKorean(expectedRaw) || hasKorean(userInput);

  if (normUser === normFull) return true;
  if (checkKorean && stripAllSpaces(normUser) === stripAllSpaces(normFull)) {
    return true;
  }

  const variants = expectedRaw
    .split(/[\/,]/)
    .map((v) => normalizeText(v))
    .filter(Boolean);

  if (variants.includes(normUser)) return true;
  if (
    checkKorean &&
    variants.some((v) => stripAllSpaces(v) === stripAllSpaces(normUser))
  ) {
    return true;
  }

  return false;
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
    pushToCloud({
      action: "record",
      id: targetWord.id,
      correct: targetWord.correct,
      wrong: targetWord.wrong,
    });
    wordHistoryBadge.textContent = `Đúng: ${targetWord.correct} | Sai: ${targetWord.wrong}`;
  }

  // Cập nhật hàng đợi Fearless Draft
  if (quizPlayStyleSelect.value === "fearless" && fearlessQueue.length > 0) {
    const currentId = fearlessQueue.shift();
    if (isCorrect) {
      fearlessRoundStats.correct += 1;
    } else {
      fearlessRoundStats.wrong += 1;
      // Nếu sai, chèn lại vào vị trí ngẫu nhiên phía sau (tránh lặp ngay câu kế tiếp nếu còn >= 2 từ)
      if (fearlessQueue.length === 0) {
        fearlessQueue.push(currentId);
      } else {
        const minIdx = Math.min(1, fearlessQueue.length);
        const insertIdx =
          minIdx +
          Math.floor(Math.random() * (fearlessQueue.length - minIdx + 1));
        fearlessQueue.splice(insertIdx, 0, currentId);
      }
    }
    updateFearlessProgressUI();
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
