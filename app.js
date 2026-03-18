const fileInput = document.getElementById("fileInput");
const parseBtn = document.getElementById("parseBtn");
const rawTextEl = document.getElementById("rawText");
const statusText = document.getElementById("statusText");
const chapterSelect = document.getElementById("chapterSelect");
const chapterMeta = document.getElementById("chapterMeta");
const vocabTableBody = document.getElementById("vocabTableBody");
const exportBtn = document.getElementById("exportBtn");

const cardWord = document.getElementById("cardWord");
const cardHint = document.getElementById("cardHint");
const cardMeaning = document.getElementById("cardMeaning");
const prevCardBtn = document.getElementById("prevCardBtn");
const revealBtn = document.getElementById("revealBtn");
const nextCardBtn = document.getElementById("nextCardBtn");
const markKnownBtn = document.getElementById("markKnownBtn");
const markUnknownBtn = document.getElementById("markUnknownBtn");
const memorizeStats = document.getElementById("memorizeStats");

const dictationPrompt = document.getElementById("dictationPrompt");
const dictationInput = document.getElementById("dictationInput");
const newQuestionBtn = document.getElementById("newQuestionBtn");
const checkAnswerBtn = document.getElementById("checkAnswerBtn");
const dictationFeedback = document.getElementById("dictationFeedback");

const stopwords = new Set([
  "und", "oder", "aber", "dass", "der", "die", "das", "ein", "eine", "einer", "eines",
  "dem", "den", "des", "im", "in", "am", "an", "auf", "mit", "zu", "zum", "zur", "von",
  "für", "ist", "sind", "war", "waren", "hat", "haben", "nicht", "auch", "wie", "was", "wer",
  "wo", "wenn", "weil", "als", "bei", "aus", "durch", "über", "unter", "vor", "nach", "nur",
  "noch", "schon", "sehr", "mehr", "wir", "ihr", "sie", "er", "es", "ich", "du", "man", "sein"
]);

const appState = {
  chapters: [],
  vocabByChapter: [],
  selectedChapter: 0,
  cardIndex: 0,
  dictationWord: null,
  progress: loadProgress()
};

fileInput.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) {
    return;
  }

  try {
    const content = await readFileContent(file);
    rawTextEl.value = content;
    statusText.textContent = `已载入文件：${file.name}`;
  } catch (error) {
    statusText.textContent = `文件读取失败：${error.message}`;
  }
});

parseBtn.addEventListener("click", () => {
  const text = rawTextEl.value.trim();
  if (!text) {
    statusText.textContent = "请先导入或粘贴文本。";
    return;
  }

  appState.chapters = splitChapters(text);
  appState.vocabByChapter = appState.chapters.map((chapter) => extractVocab(chapter.text));
  appState.selectedChapter = 0;
  appState.cardIndex = 0;
  appState.dictationWord = null;

  renderChapterSelect();
  renderChapterData();
  renderFlashcard();
  clearDictation();

  statusText.textContent = `解析完成：${appState.chapters.length} 个章节。`;
});

chapterSelect.addEventListener("change", (event) => {
  appState.selectedChapter = Number(event.target.value);
  appState.cardIndex = 0;
  appState.dictationWord = null;
  renderChapterData();
  renderFlashcard();
  clearDictation();
});

exportBtn.addEventListener("click", () => {
  if (!appState.chapters.length) {
    statusText.textContent = "暂无可导出的词库。";
    return;
  }

  const output = appState.chapters.map((chapter, idx) => ({
    chapter: chapter.title,
    words: appState.vocabByChapter[idx]
  }));

  const blob = new Blob([JSON.stringify(output, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "german-vocab.json";
  a.click();
  URL.revokeObjectURL(url);
});

prevCardBtn.addEventListener("click", () => moveCard(-1));
nextCardBtn.addEventListener("click", () => moveCard(1));

revealBtn.addEventListener("click", () => {
  cardMeaning.classList.remove("hidden");
});

markKnownBtn.addEventListener("click", () => markWord(true));
markUnknownBtn.addEventListener("click", () => markWord(false));

newQuestionBtn.addEventListener("click", () => newDictationQuestion());
checkAnswerBtn.addEventListener("click", () => checkDictationAnswer());

dictationInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    checkDictationAnswer();
  }
});

function loadProgress() {
  try {
    return JSON.parse(localStorage.getItem("de_vocab_progress") || "{}");
  } catch {
    return {};
  }
}

function saveProgress() {
  localStorage.setItem("de_vocab_progress", JSON.stringify(appState.progress));
}

async function readFileContent(file) {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".docx")) {
    if (!window.mammoth) {
      throw new Error("DOCX 解析库尚未加载，请稍后重试");
    }
    const arrayBuffer = await file.arrayBuffer();
    const result = await window.mammoth.extractRawText({ arrayBuffer });
    return result.value;
  }

  return await file.text();
}

function splitChapters(text) {
  const lines = text.split(/\r?\n/);
  const markers = [];

  lines.forEach((line, index) => {
    const clean = line.trim();
    if (!clean) {
      return;
    }

    const chapterLike = /^(kapitel|chapter|lektion|teil|abschnitt)\s*\d+/i.test(clean);
    const markdownLike = /^#{1,3}\s+/.test(clean);
    const numericLike = /^\d+[.)]\s+/.test(clean);

    if (chapterLike || markdownLike || numericLike) {
      markers.push({ title: clean.replace(/^#{1,3}\s+/, ""), lineIndex: index });
    }
  });

  if (!markers.length) {
    // Fallback: split by paragraph groups when no heading is found.
    const paragraphs = text.split(/\n\s*\n/).filter(Boolean);
    const chunks = [];
    const size = 5;
    for (let i = 0; i < paragraphs.length; i += size) {
      chunks.push(paragraphs.slice(i, i + size).join("\n\n"));
    }
    return chunks.map((chunk, idx) => ({ title: `Kapitel ${idx + 1}`, text: chunk }));
  }

  const chapters = [];
  for (let i = 0; i < markers.length; i += 1) {
    const start = markers[i].lineIndex;
    const end = i === markers.length - 1 ? lines.length : markers[i + 1].lineIndex;
    const chapterLines = lines.slice(start + 1, end).join("\n").trim();
    chapters.push({
      title: markers[i].title,
      text: chapterLines || "(章节内容为空)"
    });
  }

  return chapters;
}

function extractVocab(text) {
  const words = text.match(/\b[A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß-]{2,}\b/g) || [];
  const sentences = splitSentences(text);
  const map = new Map();

  words.forEach((original) => {
    const lower = original.toLowerCase();
    if (stopwords.has(lower)) {
      return;
    }

    const lemma = normalizeWord(lower);
    if (!lemma || stopwords.has(lemma)) {
      return;
    }

    if (!map.has(lemma)) {
      map.set(lemma, {
        word: lemma,
        count: 0,
        example: findExample(sentences, original),
        meaning: ""
      });
    }

    map.get(lemma).count += 1;
  });

  return [...map.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 120);
}

function normalizeWord(word) {
  let result = word.replace(/^-+|-+$/g, "");
  result = result.replace(/(en|ern|er|em|es|e|n|s)$/i, "");
  if (result.length < 3) {
    return "";
  }
  return result;
}

function splitSentences(text) {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 10);
}

function findExample(sentences, word) {
  const hit = sentences.find((s) => new RegExp(`\\b${escapeRegExp(word)}\\b`, "i").test(s));
  return hit || "";
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderChapterSelect() {
  chapterSelect.innerHTML = "";
  appState.chapters.forEach((chapter, idx) => {
    const option = document.createElement("option");
    option.value = String(idx);
    option.textContent = `${idx + 1}. ${chapter.title}`;
    chapterSelect.appendChild(option);
  });
}

function renderChapterData() {
  const vocab = appState.vocabByChapter[appState.selectedChapter] || [];
  const chapter = appState.chapters[appState.selectedChapter];

  chapterMeta.textContent = chapter
    ? `章节：${chapter.title} ｜ 词条：${vocab.length}`
    : "暂无章节";

  vocabTableBody.innerHTML = "";

  vocab.forEach((item) => {
    const tr = document.createElement("tr");
    const wordKey = buildWordKey(appState.selectedChapter, item.word);
    const savedMeaning = appState.progress[wordKey]?.meaning || item.meaning || "";

    tr.innerHTML = `
      <td>${item.word}</td>
      <td>${item.count}</td>
      <td>${escapeHtml(item.example || "-")}</td>
      <td>
        <input class="meaning-input" data-word="${item.word}" type="text" value="${escapeHtml(savedMeaning)}" placeholder="例如：重要的" />
      </td>
    `;
    vocabTableBody.appendChild(tr);
  });

  vocabTableBody.querySelectorAll(".meaning-input").forEach((input) => {
    input.addEventListener("change", (event) => {
      const word = event.target.getAttribute("data-word");
      const key = buildWordKey(appState.selectedChapter, word);
      if (!appState.progress[key]) {
        appState.progress[key] = { known: 0, unknown: 0, meaning: "" };
      }
      appState.progress[key].meaning = event.target.value.trim();
      saveProgress();
      renderFlashcard();
    });
  });
}

function buildWordKey(chapterIndex, word) {
  return `${chapterIndex}:${word}`;
}

function currentVocab() {
  return appState.vocabByChapter[appState.selectedChapter] || [];
}

function moveCard(step) {
  const vocab = currentVocab();
  if (!vocab.length) {
    return;
  }
  appState.cardIndex = (appState.cardIndex + step + vocab.length) % vocab.length;
  renderFlashcard();
}

function renderFlashcard() {
  const vocab = currentVocab();
  if (!vocab.length) {
    cardWord.textContent = "没有可背诵的词";
    cardHint.textContent = "";
    cardMeaning.textContent = "";
    memorizeStats.textContent = "无数据";
    return;
  }

  const item = vocab[appState.cardIndex % vocab.length];
  const key = buildWordKey(appState.selectedChapter, item.word);
  const rec = appState.progress[key] || { known: 0, unknown: 0, meaning: "" };

  cardWord.textContent = item.word;
  cardHint.textContent = item.example ? `例句：${item.example}` : "暂无例句";
  cardMeaning.textContent = rec.meaning || "未填写释义";
  cardMeaning.classList.add("hidden");

  memorizeStats.textContent = `掌握记录：认识 ${rec.known} 次 ｜ 不熟 ${rec.unknown} 次`;
}

function markWord(isKnown) {
  const vocab = currentVocab();
  if (!vocab.length) {
    return;
  }

  const item = vocab[appState.cardIndex % vocab.length];
  const key = buildWordKey(appState.selectedChapter, item.word);

  if (!appState.progress[key]) {
    appState.progress[key] = { known: 0, unknown: 0, meaning: "" };
  }

  if (isKnown) {
    appState.progress[key].known += 1;
  } else {
    appState.progress[key].unknown += 1;
  }

  saveProgress();
  moveCard(1);
}

function clearDictation() {
  dictationPrompt.textContent = "点击“新题目”开始默写";
  dictationInput.value = "";
  dictationFeedback.textContent = "";
}

function newDictationQuestion() {
  const vocab = currentVocab();
  if (!vocab.length) {
    dictationPrompt.textContent = "当前章节没有词条。";
    return;
  }

  const index = Math.floor(Math.random() * vocab.length);
  const item = vocab[index];
  appState.dictationWord = item;

  const key = buildWordKey(appState.selectedChapter, item.word);
  const meaning = appState.progress[key]?.meaning || "未填写释义";
  const first = item.word[0] || "?";
  const sentence = item.example ? hideWordInSentence(item.example, item.word) : "无例句";

  dictationPrompt.textContent = `提示：释义 ${meaning} ｜ 首字母 ${first} ｜ 长度 ${item.word.length} ｜ 例句 ${sentence}`;
  dictationInput.value = "";
  dictationInput.focus();
  dictationFeedback.textContent = "";
}

function hideWordInSentence(sentence, word) {
  const reg = new RegExp(`\\b${escapeRegExp(word)}\\b`, "ig");
  return sentence.replace(reg, "____");
}

function checkDictationAnswer() {
  if (!appState.dictationWord) {
    dictationFeedback.textContent = "请先生成题目。";
    return;
  }

  const answer = dictationInput.value.trim().toLowerCase();
  if (!answer) {
    dictationFeedback.textContent = "请先输入答案。";
    return;
  }

  const target = appState.dictationWord.word.toLowerCase();
  const distance = levenshtein(answer, target);

  if (answer === target || distance <= 1) {
    dictationFeedback.textContent = `正确，标准答案：${target}`;
  } else {
    dictationFeedback.textContent = `不正确，标准答案：${target}（你的答案编辑距离 ${distance}）`;
  }
}

function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i += 1) dp[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) dp[0][j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }

  return dp[a.length][b.length];
}

function escapeHtml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
