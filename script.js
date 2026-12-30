const QUIZ_LENGTH = 10;
const QUIZ_ROUNDS_PER_LEVEL = 10;
const FLASHCARD_SET_SIZE = 50;
const ELO_STARTING = 800;
const ELO_MINIMUM = 100;
const ELO_POINTS = {
  easy: { gain: 12, loss: 18 },
  medium: { gain: 20, loss: 14 },
  hard: { gain: 30, loss: 14 },
};
const VERY_HARD_BONUS = 1.5;
const BEST_QUIZ_SCORE_KEY = "vocab-best-quiz-score";
const USER_ELO_KEY = "vocab-user-elo-v2";
const STREAK_KEY = "vocab-streak";
const LAST_ACTIVE_KEY = "vocab-last-active";
const PERFORMANCE_HISTORY_KEY = "vocab-performance-history";
const LEADERBOARD_KEY = "vocab-leaderboard-v2";
const USERNAME_KEY = "vocab-username";
const QUOTE_KEY = "vocab-quote";
const SEEN_QUOTES_KEY = "vocab-quotes-seen";

const FLASHCARD_SETS = Array.from({ length: Math.ceil(VOCAB_WORDS.length / FLASHCARD_SET_SIZE) }, (_, index) =>
  VOCAB_WORDS.slice(index * FLASHCARD_SET_SIZE, (index + 1) * FLASHCARD_SET_SIZE)
);

const state = {
  currentMode: "flashcards",
  flashcardSetIndex: 0,
  flashcards: [...FLASHCARD_SETS[0]],
  cardIndex: 0,
  touch: { startX: 0, startY: 0, suppressClick: false },
  mastered: new Set(JSON.parse(localStorage.getItem("vocab-mastered") || "[]")),
  bestScore: Number(localStorage.getItem(BEST_QUIZ_SCORE_KEY) || 0),
  userElo: Number(localStorage.getItem(USER_ELO_KEY) || ELO_STARTING),
  streak: Number(localStorage.getItem(STREAK_KEY) || 0),
  lastActive: localStorage.getItem(LAST_ACTIVE_KEY) || null,
  username: localStorage.getItem(USERNAME_KEY) || "",
  lastResult: null,
  performanceHistory: JSON.parse(localStorage.getItem(PERFORMANCE_HISTORY_KEY) || "[]"),
  quiz: { level: "easy", roundIndex: 0, questionIndex: 0, correct: 0, eloChange: 0, current: null, answered: false, complete: false },
  analogies: { level: "easy", setIndex: 0, questionIndex: 0, answered: false },
  match: { board: [], selected: [], matched: 0, locked: false },
  speed: { timer: 30, score: 0, current: null, intervalId: null, active: false },
};

const elements = {
  modeCards: document.querySelectorAll(".mode-card"),
  panels: document.querySelectorAll(".study-panel"),
  homeView: document.getElementById("home-view"),
  studyNav: document.getElementById("study-nav"),
  usernameForm: document.getElementById("username-form"),
  usernameInput: document.getElementById("username-input"),
  usernameFeedback: document.getElementById("username-feedback"),
  wordCount: document.getElementById("word-count"),
  masteredCount: document.getElementById("mastered-count"),
  flashcard: document.getElementById("flashcard"),
  speakWord: document.getElementById("speak-word"),
  cardWord: document.getElementById("card-word"),
  cardPart: document.getElementById("card-part"),
  cardDefinition: document.getElementById("card-definition"),
  cardExample: document.getElementById("card-example"),
  cardStatus: document.getElementById("card-status"),
  flashcardSet: document.getElementById("flashcard-set"),
  flashcardSearch: document.getElementById("flashcard-search"),
  quizLevel: document.getElementById("quiz-level"),
  quizWord: document.getElementById("quiz-word"),
  quizOptions: document.getElementById("quiz-options"),
  quizFeedback: document.getElementById("quiz-feedback"),
  quizSummary: document.getElementById("quiz-summary"),
  quizProgress: document.getElementById("quiz-progress"),
  quizScore: document.getElementById("quiz-score"),
  analogyLevel: document.getElementById("analogy-level"),
  analogyStem: document.getElementById("analogy-stem"),
  analogyOptions: document.getElementById("analogy-options"),
  analogyFeedback: document.getElementById("analogy-feedback"),
  analogyExplanation: document.getElementById("analogy-explanation"),
  analogyProgress: document.getElementById("analogy-progress"),
  matchGrid: document.getElementById("match-grid"),
  matchFeedback: document.getElementById("match-feedback"),
  speedTimer: document.getElementById("speed-timer"),
  speedWord: document.getElementById("speed-word"),
  speedOptions: document.getElementById("speed-options"),
  speedFeedback: document.getElementById("speed-feedback"),
  speedScore: document.getElementById("speed-score"),
  wordbankSearch: document.getElementById("wordbank-search"),
  wordbankList: document.getElementById("wordbank-list"),
  streakCount: document.getElementById("streak-count"),
  eloRating: document.getElementById("elo-rating"),
  leaderboardBody: document.getElementById("leaderboard-body"),
  refreshLeaderboard: document.getElementById("refresh-leaderboard"),
  yourRank: document.getElementById("your-rank"),
  weakWordsList: document.getElementById("weak-words-list"),
  categoryPerformance: document.getElementById("category-performance"),
  improvementSuggestions: document.getElementById("improvement-suggestions"),
  clearAnalysis: document.getElementById("clear-analysis"),
};

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sampleWords(excludedWord, count) {
  return shuffle(VOCAB_WORDS.filter((entry) => entry.word !== excludedWord)).slice(0, count);
}

function quizDifficultyScore(entry) {
  let score = entry.word.length + entry.definition.split(" ").length;
  if (entry.part === "adverb" || entry.part === "conjunction") {
    score += 2;
  }
  if (/(tion|sion|ious|eous|ph|mn|ps|x)/i.test(entry.word)) {
    score += 1;
  }
  return score;
}

function buildQuizBanks() {
  const sorted = [...VOCAB_WORDS].sort((left, right) => quizDifficultyScore(left) - quizDifficultyScore(right));
  const third = Math.floor(sorted.length / 3);
  const pools = {
    easy: shuffle(sorted.slice(0, third)),
    medium: shuffle(sorted.slice(third, third * 2)),
    hard: shuffle(sorted.slice(third * 2)),
  };
  return Object.fromEntries(
    Object.entries(pools).map(([level, pool]) => {
      const rounds = [];
      for (let roundIndex = 0; roundIndex < QUIZ_ROUNDS_PER_LEVEL; roundIndex += 1) {
        const start = roundIndex * QUIZ_LENGTH;
        rounds.push(pool.slice(start, start + QUIZ_LENGTH));
      }
      return [level, { pool, rounds }];
    })
  );
}

const QUIZ_BANKS = buildQuizBanks();
const VERY_HARD_WORDS = new Set(
  [...VOCAB_WORDS]
    .sort((left, right) => quizDifficultyScore(right) - quizDifficultyScore(left))
    .slice(0, Math.round(VOCAB_WORDS.length / 10))
    .map((entry) => entry.id)
);

function questionPoints(entry) {
  const { gain, loss } = ELO_POINTS[state.quiz.level];
  return { gain: VERY_HARD_WORDS.has(entry.id) ? Math.round(gain * VERY_HARD_BONUS) : gain, loss };
}

function formatChange(change) {
  return change > 0 ? `+${change}` : `${change}`;
}
const WORDS_BY_ID = new Map(VOCAB_WORDS.map((entry) => [entry.id, entry]));

function setMode(mode) {
  state.currentMode = mode;
  elements.modeCards.forEach((button) => button.classList.toggle("active", button.dataset.mode === mode));
  elements.panels.forEach((panel) => panel.classList.toggle("active", panel.id === mode));
}

function showQuote(text, author) {
  document.getElementById("qotd-text").textContent = text;
  document.getElementById("qotd-author").textContent = author;
}

let quoteRequest = null;

async function renderQuoteOfTheDay() {
  const today = new Date().toDateString();
  const saved = JSON.parse(localStorage.getItem(QUOTE_KEY) || "null");
  if (saved && saved.date === today) {
    showQuote(`“${saved.text}”`, `— ${saved.author}`);
    return;
  }
  if (quoteRequest) return;

  showQuote("Loading today’s quote…", "");
  try {
    quoteRequest = fetch("https://dummyjson.com/quotes?limit=0", { signal: AbortSignal.timeout(10000) });
    const response = await quoteRequest;
    if (!response.ok) throw new Error(response.status);
    const { quotes } = await response.json();
    const seen = new Set(JSON.parse(localStorage.getItem(SEEN_QUOTES_KEY) || "[]"));
    const unseen = quotes.filter(({ quote }) => !seen.has(quote.trim().toLowerCase()));
    if (!unseen.length) {
      showQuote("You’ve seen every quote available.", "");
      return;
    }
    const { quote, author } = unseen[Math.floor(Math.random() * unseen.length)];
    seen.add(quote.trim().toLowerCase());
    localStorage.setItem(SEEN_QUOTES_KEY, JSON.stringify([...seen]));
    localStorage.setItem(QUOTE_KEY, JSON.stringify({ date: today, text: quote.trim(), author }));
    showQuote(`“${quote.trim()}”`, `— ${author}`);
  } catch {
    showQuote("Couldn’t load today’s quote. Check your internet connection.", "");
  } finally {
    quoteRequest = null;
  }
}

function showScreen() {
  renderQuoteOfTheDay();
  const mode = window.location.hash.slice(1);
  const isStudy = [...elements.panels].some((panel) => panel.id === mode);
  elements.homeView.hidden = isStudy;
  elements.studyNav.hidden = !isStudy;
  setMode(isStudy ? mode : "home");
  if (mode === "games") {
    startSpeedRound();
  } else {
    window.clearInterval(state.speed.intervalId);
    state.speed.active = false;
  }
  updateMetrics();
  window.scrollTo(0, 0);
}

function saveProgress() {
  localStorage.setItem("vocab-mastered", JSON.stringify([...state.mastered]));
  localStorage.setItem(BEST_QUIZ_SCORE_KEY, String(state.bestScore));
  updateMetrics();
}

function currentFlashcardSet() {
  return FLASHCARD_SETS[state.flashcardSetIndex] || [];
}

function populateFlashcardSets() {
  elements.flashcardSet.innerHTML = "";
  FLASHCARD_SETS.forEach((set, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = `Set ${index + 1} (${set.length} cards)`;
    elements.flashcardSet.appendChild(option);
  });
}

function updateFlashcardDeck() {
  const query = elements.flashcardSearch.value.trim().toLowerCase();
  const source = currentFlashcardSet();
  state.flashcards = source.filter((entry) => {
    if (!query) {
      return true;
    }
    return entry.word.toLowerCase().includes(query) || entry.definition.toLowerCase().includes(query);
  });
  state.cardIndex = 0;
  renderFlashcard();
}

function renderFlashcard() {
  if (!state.flashcards.length) {
    elements.cardWord.textContent = "No matches";
    elements.cardPart.textContent = "";
    elements.cardDefinition.textContent = "Try a different search to pull words back into the deck.";
    elements.cardExample.textContent = "";
    elements.cardStatus.textContent = "";
    return;
  }

  const card = state.flashcards[state.cardIndex];
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  elements.speakWord.classList.remove("speaking");
  elements.flashcard.classList.remove("flipped");
  elements.cardWord.textContent = card.word;
  elements.cardPart.textContent = card.part;
  elements.cardDefinition.textContent = card.definition;
  elements.cardExample.textContent = card.example;
  elements.cardStatus.textContent = state.mastered.has(card.word)
    ? "Mastered"
    : `Set ${state.flashcardSetIndex + 1} of ${FLASHCARD_SETS.length} • Card ${state.cardIndex + 1} of ${state.flashcards.length}`;
}

function speakCurrentWord(event) {
  event.stopPropagation();
  const current = state.flashcards[state.cardIndex];
  if (!current || !("speechSynthesis" in window)) {
    elements.cardStatus.textContent = current
      ? "Speech isn't available in this browser."
      : "";
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(current.word);
  utterance.rate = 0.9;
  utterance.pitch = 1;
  utterance.onstart = () => {
    elements.speakWord.classList.add("speaking");
    elements.cardStatus.textContent = `Speaking: ${current.word}`;
  };
  utterance.onend = () => {
    elements.speakWord.classList.remove("speaking");
    elements.cardStatus.textContent = state.mastered.has(current.word)
      ? "Mastered"
      : `Set ${state.flashcardSetIndex + 1} of ${FLASHCARD_SETS.length} • Card ${state.cardIndex + 1} of ${state.flashcards.length}`;
  };
  utterance.onerror = () => {
    elements.speakWord.classList.remove("speaking");
    elements.cardStatus.textContent = "Couldn't speak that word just now.";
  };
  window.speechSynthesis.speak(utterance);
}

function updateFlashcardSearch() {
  updateFlashcardDeck();
}

function changeFlashcardSet() {
  state.flashcardSetIndex = Number(elements.flashcardSet.value);
  state.cardIndex = 0;
  elements.flashcardSearch.value = "";
  updateFlashcardDeck();
}

function nextCard(step) {
  if (!state.flashcards.length) {
    return;
  }
  state.cardIndex = (state.cardIndex + step + state.flashcards.length) % state.flashcards.length;
  renderFlashcard();
}

function handleFlashcardTouchStart(event) {
  const touch = event.changedTouches[0];
  state.touch.startX = touch.clientX;
  state.touch.startY = touch.clientY;
  state.touch.suppressClick = false;
}

function handleFlashcardTouchEnd(event) {
  const touch = event.changedTouches[0];
  const deltaX = touch.clientX - state.touch.startX;
  const deltaY = touch.clientY - state.touch.startY;
  if (Math.abs(deltaX) > 55 && Math.abs(deltaX) > Math.abs(deltaY) * 1.4) {
    state.touch.suppressClick = true;
    nextCard(deltaX < 0 ? 1 : -1);
  }
}

function toggleMastered() {
  const current = state.flashcards[state.cardIndex];
  if (!current) {
    return;
  }
  if (state.mastered.has(current.word)) {
    state.mastered.delete(current.word);
  } else {
    state.mastered.add(current.word);
  }
  saveProgress();
  renderFlashcard();
}

function currentQuizBank() {
  return QUIZ_BANKS[state.quiz.level];
}

function currentQuizRound() {
  return currentQuizBank().rounds[state.quiz.roundIndex];
}

function renderQuizMeta() {
  const levelLabel = state.quiz.level[0].toUpperCase() + state.quiz.level.slice(1);
  elements.quizProgress.textContent =
    `${levelLabel} • Quiz ${state.quiz.roundIndex + 1} of ${QUIZ_ROUNDS_PER_LEVEL} • Question ${state.quiz.questionIndex + 1} of ${QUIZ_LENGTH}`;
  elements.quizScore.textContent = `Score ${state.quiz.correct}/${QUIZ_LENGTH} • ELO ${formatChange(state.quiz.eloChange)}`;
}

function newQuizQuestion() {
  if (state.quiz.complete) {
    return;
  }
  if (state.quiz.current && !state.quiz.answered) {
    elements.quizFeedback.textContent = "Answer the current question before moving on.";
    return;
  }
  state.quiz.answered = false;
  const correct = currentQuizRound()[state.quiz.questionIndex];
  const distractorPool = currentQuizBank().pool.filter((entry) => entry.word !== correct.word);
  const options = shuffle([
    correct.definition,
    ...shuffle(distractorPool).slice(0, 3).map((entry) => entry.definition),
  ]);
  state.quiz.current = { correct, options };
  elements.quizLevel.value = state.quiz.level;
  elements.quizWord.textContent = correct.word;
  elements.quizOptions.innerHTML = "";
  const points = questionPoints(correct);
  const label = VERY_HARD_WORDS.has(correct.id) ? "★ Very hard word! " : "";
  elements.quizFeedback.textContent = `${label}Correct: +${points.gain} ELO. Wrong: −${points.loss} ELO.`;
  elements.quizSummary.textContent = "";
  document.getElementById("next-question").textContent = "Next Question";
  options.forEach((option) => {
    const button = document.createElement("button");
    button.className = "option-btn";
    button.textContent = option;
    button.addEventListener("click", () => answerQuiz(button, option));
    elements.quizOptions.appendChild(button);
  });
  renderQuizMeta();
}

function answerQuiz(button, option) {
  if (state.quiz.answered || !state.quiz.current || state.quiz.complete) {
    return;
  }
  state.quiz.answered = true;
  const isCorrect = option === state.quiz.current.correct.definition;
  const points = questionPoints(state.quiz.current.correct);
  const change = isCorrect ? points.gain : -points.loss;
  state.quiz.eloChange += change;
  if (isCorrect) {
    state.quiz.correct += 1;
    button.classList.add("correct");
    elements.quizFeedback.textContent = `Correct. Nice work. ${formatChange(change)} ELO`;
  } else {
    button.classList.add("wrong");
    elements.quizFeedback.textContent = `Not quite. ${state.quiz.current.correct.word} means "${state.quiz.current.correct.definition}." ${formatChange(change)} ELO`;
    [...elements.quizOptions.children].forEach((choice) => {
      if (choice.textContent === state.quiz.current.correct.definition) {
        choice.classList.add("correct");
      }
    });
  }
  recordPerformance(state.quiz.current.correct.id, isCorrect);
  renderQuizMeta();
}

function resetQuiz() {
  state.quiz.correct = 0;
  state.quiz.eloChange = 0;
  state.quiz.questionIndex = 0;
  state.quiz.current = null;
  state.quiz.answered = false;
  state.quiz.complete = false;
  state.lastResult = null;
  elements.usernameForm.hidden = true;
  elements.quizFeedback.textContent = "";
  elements.quizSummary.textContent = "";
  newQuizQuestion();
}

function finishQuiz() {
  state.quiz.complete = true;
  state.quiz.current = null;
  const percent = Math.round((state.quiz.correct / QUIZ_LENGTH) * 100);
  elements.quizWord.textContent = "Round complete";
  elements.quizOptions.innerHTML = "";
  elements.quizFeedback.textContent = `You finished all ${QUIZ_LENGTH} questions.`;
  elements.quizSummary.textContent = `Final score: ${state.quiz.correct}/${QUIZ_LENGTH} (${percent}%). Press Reset Quiz to play another round.`;
  const levelLabel = state.quiz.level[0].toUpperCase() + state.quiz.level.slice(1);
  elements.quizProgress.textContent = `${levelLabel} • Quiz ${state.quiz.roundIndex + 1} of ${QUIZ_ROUNDS_PER_LEVEL} • Round Complete`;
  elements.quizScore.textContent = `Score ${state.quiz.correct}/${QUIZ_LENGTH} • ELO ${formatChange(state.quiz.eloChange)}`;
  document.getElementById("next-question").textContent =
    state.quiz.roundIndex === QUIZ_ROUNDS_PER_LEVEL - 1 ? "Restart Level" : "Next Quiz";

  updateStreakAndElo(percent, state.quiz.eloChange);
  elements.quizSummary.textContent += ` ELO ${formatChange(state.userElo - state.lastResult.before.elo)}, now ${state.userElo}.`;
  renderAnalysis();
  elements.usernameForm.hidden = false;
  elements.usernameForm.querySelector("button").disabled = false;
  elements.usernameInput.value = state.username;
  elements.usernameFeedback.textContent = "";

  if (percent > state.bestScore) {
    state.bestScore = percent;
    saveProgress();
  }
}

function advanceQuiz() {
  if (state.quiz.complete) {
    state.quiz.roundIndex = (state.quiz.roundIndex + 1) % QUIZ_ROUNDS_PER_LEVEL;
    resetQuiz();
    return;
  }
  if (!state.quiz.answered) {
    elements.quizFeedback.textContent = "Answer the current question before moving on.";
    return;
  }
  state.quiz.questionIndex += 1;
  if (state.quiz.questionIndex >= QUIZ_LENGTH) {
    finishQuiz();
    return;
  }
  state.quiz.current = null;
  state.quiz.answered = false;
  newQuizQuestion();
}

function changeQuizLevel() {
  state.quiz.level = elements.quizLevel.value;
  state.quiz.roundIndex = 0;
  resetQuiz();
}

function currentAnalogyBank() {
  return ANALOGY_LEVELS[state.analogies.level];
}

function currentAnalogyItem() {
  return currentAnalogyBank()[state.analogies.setIndex][state.analogies.questionIndex];
}

function renderAnalogy() {
  const item = currentAnalogyItem();
  const levelLabel = state.analogies.level[0].toUpperCase() + state.analogies.level.slice(1);
  state.analogies.answered = false;
  elements.analogyLevel.value = state.analogies.level;
  elements.analogyStem.textContent = item.stem;
  elements.analogyOptions.innerHTML = "";
  elements.analogyFeedback.textContent = "";
  elements.analogyExplanation.textContent = "";
  elements.analogyProgress.textContent =
    `${levelLabel} • Set ${state.analogies.setIndex + 1} of 15 • Question ${state.analogies.questionIndex + 1} of 20`;
  item.options.forEach((option) => {
    const button = document.createElement("button");
    button.className = "option-btn";
    button.textContent = option;
    button.addEventListener("click", () => answerAnalogy(button, option, item.answer));
    elements.analogyOptions.appendChild(button);
  });
}

function answerAnalogy(button, option, answer) {
  if (state.analogies.answered) {
    return;
  }
  state.analogies.answered = true;
  if (option === answer) {
    button.classList.add("correct");
    elements.analogyFeedback.textContent = "Correct relationship.";
  } else {
    button.classList.add("wrong");
    elements.analogyFeedback.textContent = `Better pick: ${answer}.`;
    [...elements.analogyOptions.children].forEach((choice) => {
      if (choice.textContent === answer) {
        choice.classList.add("correct");
      }
    });
  }
  elements.analogyExplanation.textContent = currentAnalogyItem().explanation;
}

function nextAnalogy() {
  if (!state.analogies.answered) {
    elements.analogyFeedback.textContent = "Choose an answer before moving to the next analogy.";
    return;
  }
  state.analogies.questionIndex += 1;
  if (state.analogies.questionIndex >= 20) {
    state.analogies.questionIndex = 0;
    state.analogies.setIndex += 1;
    if (state.analogies.setIndex >= 15) {
      state.analogies.setIndex = 0;
      elements.analogyFeedback.textContent = `You finished all 15 ${state.analogies.level} sets. Starting again at Set 1.`;
    }
  }
  renderAnalogy();
}

function changeAnalogyLevel() {
  state.analogies.level = elements.analogyLevel.value;
  state.analogies.setIndex = 0;
  state.analogies.questionIndex = 0;
  state.analogies.answered = false;
  renderAnalogy();
}

function buildMatchBoard() {
  state.match = { board: [], selected: [], matched: 0, locked: false };
  const chosen = shuffle(VOCAB_WORDS).slice(0, 6);
  const cards = shuffle([
    ...chosen.map((entry) => ({ id: entry.word, pairId: entry.id, type: "word", text: entry.word })),
    ...chosen.map((entry) => ({
      id: `${entry.word}-def`,
      pairId: entry.id,
      type: "definition",
      text: entry.definition,
    })),
  ]);
  state.match.board = cards.map((card) => ({ ...card, revealed: false, matched: false }));
  elements.matchFeedback.textContent = "Match each word with its meaning.";
  renderMatchBoard();
}

function renderMatchBoard() {
  elements.matchGrid.innerHTML = "";
  state.match.board.forEach((card, index) => {
    const button = document.createElement("button");
    button.className = `match-tile${card.revealed ? " revealed" : ""}${card.matched ? " matched" : ""}`;
    button.textContent = card.revealed || card.matched ? card.text : "?";
    button.disabled = card.matched || state.match.locked;
    button.addEventListener("click", () => selectMatchCard(index));
    elements.matchGrid.appendChild(button);
  });
}

function selectMatchCard(index) {
  const card = state.match.board[index];
  if (card.revealed || card.matched || state.match.locked) {
    return;
  }
  card.revealed = true;
  state.match.selected.push(index);
  renderMatchBoard();
  if (state.match.selected.length < 2) {
    return;
  }
  const [firstIndex, secondIndex] = state.match.selected;
  const first = state.match.board[firstIndex];
  const second = state.match.board[secondIndex];
  if (first.pairId === second.pairId && first.type !== second.type) {
    first.matched = true;
    second.matched = true;
    state.match.selected = [];
    state.match.matched += 1;
    elements.matchFeedback.textContent = state.match.matched === 6 ? "Board cleared. Strong memory run." : "Match found.";
    renderMatchBoard();
    return;
  }
  state.match.locked = true;
  elements.matchFeedback.textContent = "No match. Try again.";
  window.setTimeout(() => {
    first.revealed = false;
    second.revealed = false;
    state.match.selected = [];
    state.match.locked = false;
    renderMatchBoard();
  }, 750);
}

function setSpeedTimerVisual() {
  const degrees = (state.speed.timer / 30) * 360;
  document.querySelector(".timer-ring").style.background =
    `radial-gradient(circle at center, rgba(255, 255, 255, 0.96) 0 52%, transparent 53%), conic-gradient(var(--primary) 0deg, var(--gold) ${degrees}deg, rgba(28, 36, 48, 0.1) ${degrees}deg)`;
}

function newSpeedQuestion() {
  const correct = VOCAB_WORDS[Math.floor(Math.random() * VOCAB_WORDS.length)];
  const options = shuffle([
    correct.definition,
    ...sampleWords(correct.word, 3).map((entry) => entry.definition),
  ]);
  state.speed.current = { correct, options };
  elements.speedWord.textContent = correct.word;
  elements.speedOptions.innerHTML = "";
  options.forEach((option) => {
    const button = document.createElement("button");
    button.className = "option-btn";
    button.textContent = option;
    button.addEventListener("click", () => answerSpeed(button, option));
    elements.speedOptions.appendChild(button);
  });
}

function answerSpeed(button, option) {
  if (!state.speed.active || !state.speed.current) {
    return;
  }
  if (option === state.speed.current.correct.definition) {
    state.speed.score += 1;
    elements.speedFeedback.textContent = "Correct. Keep going.";
    button.classList.add("correct");
    elements.speedScore.textContent = String(state.speed.score);
    window.setTimeout(newSpeedQuestion, 180);
  } else {
    button.classList.add("wrong");
    elements.speedFeedback.textContent = `Quick reset: ${state.speed.current.correct.definition}.`;
    [...elements.speedOptions.children].forEach((choice) => {
      if (choice.textContent === state.speed.current.correct.definition) {
        choice.classList.add("correct");
      }
    });
  }
}

function startSpeedRound() {
  window.clearInterval(state.speed.intervalId);
  state.speed = { timer: 30, score: 0, current: null, intervalId: null, active: true };
  elements.speedTimer.textContent = "30";
  elements.speedScore.textContent = "0";
  elements.speedFeedback.textContent = "Go.";
  setSpeedTimerVisual();
  newSpeedQuestion();
  state.speed.intervalId = window.setInterval(() => {
    state.speed.timer -= 1;
    elements.speedTimer.textContent = String(state.speed.timer);
    setSpeedTimerVisual();
    if (state.speed.timer <= 0) {
      window.clearInterval(state.speed.intervalId);
      state.speed.active = false;
      elements.speedFeedback.textContent = `Time. You scored ${state.speed.score} in 30 seconds.`;
    }
  }, 1000);
}

function renderWordBank() {
  const query = elements.wordbankSearch.value.trim().toLowerCase();
  const words = VOCAB_WORDS.filter((entry) => {
    if (!query) {
      return true;
    }
    return entry.word.toLowerCase().includes(query) || entry.definition.toLowerCase().includes(query);
  });
  elements.wordbankList.innerHTML = "";
  words.sort((left, right) => left.word.localeCompare(right.word)).forEach((entry) => {
    const article = document.createElement("article");
    article.className = "word-item";
    article.innerHTML = `
      <h3>${entry.word}</h3>
      <p><strong>${entry.part}</strong> - ${entry.definition}</p>
    `;
    elements.wordbankList.appendChild(article);
  });
}

function updateStreakAndElo(quizPercentage, eloChange) {
  const today = new Date().toDateString();
  const lastActive = state.lastActive;
  
  if (lastActive !== today) {
    if (lastActive) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      if (lastActive === yesterday.toDateString()) {
        state.streak += 1;
      } else {
        state.streak = 1;
      }
    } else {
      state.streak = 1;
    }
    state.lastActive = today;
    localStorage.setItem(STREAK_KEY, state.streak);
    localStorage.setItem(LAST_ACTIVE_KEY, today);
  }

  const players = loadPlayers();
  const player = findPlayer(players, state.username);
  state.lastResult = { percent: quizPercentage, eloChange, username: state.username, before: { ...player } };
  applyResult(player, state.lastResult);
  savePlayers(players);
}

function loadPlayers() {
  const saved = JSON.parse(localStorage.getItem(LEADERBOARD_KEY) || "[]");
  const players = saved.filter((player) => player.username !== "Anonymous");
  if (!players.some((player) => player.username === "")) {
    const elo = state.username ? ELO_STARTING : state.userElo;
    players.push({ username: "", elo, tests: 0, wins: 0 });
  }
  return players;
}

function findPlayer(players, username) {
  let player = players.find((entry) => entry.username.toLowerCase() === username.toLowerCase());
  if (!player) {
    player = { username, elo: ELO_STARTING, tests: 0, wins: 0 };
    players.push(player);
  }
  return player;
}

function applyResult(player, { percent, eloChange }) {
  player.elo = Math.max(ELO_MINIMUM, player.elo + eloChange);
  player.tests = (player.tests || 0) + 1;
  player.wins = (player.wins || 0) + (percent > 50 ? 1 : 0);
}

function savePlayers(players) {
  localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(players));
  state.userElo = findPlayer(players, state.username).elo;
  localStorage.setItem(USER_ELO_KEY, state.userElo);
  updateMetrics();
  renderLeaderboard();
}

function saveUsername(event) {
  event.preventDefault();
  const name = elements.usernameInput.value.trim();
  const result = state.lastResult;
  if (!name || !result) {
    elements.usernameFeedback.textContent = "Type a username first.";
    return;
  }
  const players = loadPlayers();
  const previous = findPlayer(players, result.username);
  const existing = players.find((entry) => entry.username.toLowerCase() === name.toLowerCase());
  if (existing !== previous) {
    if (!result.username && !existing) {
      previous.username = name;
    } else {
      Object.assign(previous, result.before);
      applyResult(findPlayer(players, name), result);
    }
  }
  state.username = findPlayer(players, name).username;
  localStorage.setItem(USERNAME_KEY, state.username);
  savePlayers(players.filter((player) => !player.username || player.tests > 0));
  state.lastResult = null;
  elements.usernameForm.querySelector("button").disabled = true;
  elements.usernameFeedback.textContent = `Saved! ${state.username} is rated ${state.userElo}.`;
}

function recordPerformance(wordId, correct) {
  const record = {
    wordId,
    correct,
    timestamp: Date.now(),
    elo: state.userElo,
  };
  state.performanceHistory.push(record);
  if (state.performanceHistory.length > 1000) {
    state.performanceHistory.shift();
  }
  localStorage.setItem(PERFORMANCE_HISTORY_KEY, JSON.stringify(state.performanceHistory));
}

function getWeakWords() {
  const wordStats = {};
  state.performanceHistory.forEach((record) => {
    if (!wordStats[record.wordId]) {
      wordStats[record.wordId] = { correct: 0, total: 0 };
    }
    wordStats[record.wordId].total += 1;
    if (record.correct) {
      wordStats[record.wordId].correct += 1;
    }
  });
  
  return Object.entries(wordStats)
    .map(([wordId, stats]) => ({
      wordId: parseInt(wordId),
      accuracy: stats.correct / stats.total,
      total: stats.total,
    }))
    .filter((w) => w.total >= 3)
    .sort((a, b) => a.accuracy - b.accuracy)
    .slice(0, 10)
    .map((w) => ({
      ...w,
      word: WORDS_BY_ID.get(w.wordId),
    }))
    .filter((w) => w.word);
}

function getCategoryPerformance() {
  const categoryStats = {};
  state.performanceHistory.forEach((record) => {
    const word = WORDS_BY_ID.get(record.wordId);
    if (word) {
      if (!categoryStats[word.part]) {
        categoryStats[word.part] = { correct: 0, total: 0 };
      }
      categoryStats[word.part].total += 1;
      if (record.correct) {
        categoryStats[word.part].correct += 1;
      }
    }
  });
  
  return Object.entries(categoryStats)
    .map(([part, stats]) => ({
      part,
      accuracy: stats.total > 0 ? stats.correct / stats.total : 0,
      total: stats.total,
    }))
    .sort((a, b) => a.accuracy - b.accuracy);
}

function renderAnalysis() {
  const weakWords = getWeakWords();
  const categoryPerf = getCategoryPerformance();
  
  if (weakWords.length === 0) {
    elements.weakWordsList.innerHTML = '<p class="muted">No data yet. Take some quizzes to see weak areas.</p>';
  } else {
    elements.weakWordsList.innerHTML = weakWords
      .map(
        (w) =>
          `<div class="weak-word-item">
            <span class="weak-word-word">${w.word.word}</span>
            <span class="weak-word-missed">${Math.round(w.accuracy * 100)}% (${w.total} attempts)</span>
          </div>`
      )
      .join("");
  }
  
  if (categoryPerf.length === 0) {
    elements.categoryPerformance.innerHTML = '<p class="muted">No data yet. Take some quizzes to see performance.</p>';
  } else {
    elements.categoryPerformance.innerHTML = categoryPerf
      .map(
        (c) =>
          `<div class="category-item">
            <span class="category-name">${c.part}</span>
            <div class="category-bar">
              <div class="category-bar-fill" style="width: ${Math.round(c.accuracy * 100)}%"></div>
            </div>
            <span style="margin-left: 12px; font-size: 0.9rem;">${Math.round(c.accuracy * 100)}%</span>
          </div>`
      )
      .join("");
  }
  
  const suggestions = generateSuggestions(weakWords, categoryPerf);
  if (suggestions.length === 0) {
    elements.improvementSuggestions.innerHTML = '<p class="muted">Your suggestions will appear here as you practice more.</p>';
  } else {
    elements.improvementSuggestions.innerHTML = suggestions
      .map(
        (s) =>
          `<div class="suggestion-item">
            <div class="suggestion-title">${s.title}</div>
            <div class="suggestion-text">${s.text}</div>
          </div>`
      )
      .join("");
  }
}

function generateSuggestions(weakWords, categoryPerf) {
  const suggestions = [];
  
  if (weakWords.length > 0) {
    suggestions.push({
      title: "Focus on weak areas",
      text: `You're struggling with words like "${weakWords[0].word.word}". Try reviewing these in flashcard mode and creating memory associations.`,
    });
  }
  
  const weakCategory = categoryPerf.find((c) => c.accuracy < 0.6);
  if (weakCategory) {
    suggestions.push({
      title: `Improve ${weakCategory.part}s`,
      text: `Your accuracy on ${weakCategory.part}s is only ${Math.round(weakCategory.accuracy * 100)}%. Consider practicing more ${weakCategory.part} definitions.`,
    });
  }
  
  if (state.streak >= 7) {
    suggestions.push({
      title: "Maintain your streak",
      text: `Great job! You have a ${state.streak}-day streak going. Keep practicing daily to reach 30 days!`,
    });
  }
  
  if (state.userElo > ELO_STARTING + 100) {
    suggestions.push({
      title: "Rising rating!",
      text: `Your ELO rating has improved to ${state.userElo}. You're getting stronger!`,
    });
  }
  
  return suggestions.slice(0, 3);
}

function renderLeaderboard() {
  const leaderboard = rankedPlayers();

  elements.leaderboardBody.innerHTML = "";
  elements.yourRank.textContent = "Your Rank: —";

  leaderboard.forEach((user, index) => {
    const isUserRow = user.username === state.username;
    const row = document.createElement("tr");
    if (isUserRow) {
      row.className = "user-row";
      elements.yourRank.textContent = `Your Rank: #${index + 1} of ${leaderboard.length}`;
    }

    const winRate = user.tests > 0 ? Math.round((user.wins / user.tests) * 100) : 0;
    const cells = [index + 1, `${user.username}${isUserRow ? " (You)" : ""}`, user.elo, user.tests || 0, `${winRate}%`];
    cells.forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.appendChild(cell);
    });
    elements.leaderboardBody.appendChild(row);
  });
}

function rankedPlayers() {
  return loadPlayers()
    .filter((player) => player.username)
    .sort((a, b) => b.elo - a.elo);
}

function currentStreak() {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const alive = [new Date().toDateString(), yesterday.toDateString()].includes(state.lastActive);
  return alive ? state.streak : 0;
}

function updateMetrics() {
  elements.wordCount.textContent = VOCAB_WORDS.length;
  document.querySelectorAll("[data-word-total]").forEach((node) => {
    node.textContent = VOCAB_WORDS.length;
  });
  elements.masteredCount.textContent = state.mastered.size;
  elements.streakCount.textContent = currentStreak();
  elements.eloRating.textContent = state.userElo;
  renderHomeStats();
}

function renderHomeStats() {
  const players = loadPlayers();
  const me = players.find((player) => player.username === state.username) || players[0];
  const ranked = rankedPlayers();
  const rank = ranked.findIndex((player) => player.username === state.username);
  const history = state.performanceHistory;
  const correct = history.filter((record) => record.correct).length;

  document.getElementById("welcome-title").textContent = state.username ? `Welcome back, ${state.username}!` : "Welcome!";
  document.getElementById("stat-tests").textContent = me.tests || 0;
  document.getElementById("stat-accuracy").textContent = history.length
    ? `${Math.round((correct / history.length) * 100)}%`
    : "—";
  document.getElementById("stat-best").textContent = state.bestScore ? `${state.bestScore}%` : "—";
  document.getElementById("stat-rank").textContent = rank >= 0 ? `#${rank + 1} of ${ranked.length}` : "—";
}

document.getElementById("flip-card").addEventListener("click", () => elements.flashcard.classList.toggle("flipped"));
elements.flashcard.addEventListener("click", () => {
  if (state.touch.suppressClick) {
    state.touch.suppressClick = false;
    return;
  }
  elements.flashcard.classList.toggle("flipped");
});
elements.flashcard.addEventListener("touchstart", handleFlashcardTouchStart, { passive: true });
elements.flashcard.addEventListener("touchend", handleFlashcardTouchEnd, { passive: true });
elements.speakWord.addEventListener("click", speakCurrentWord);
document.getElementById("prev-card").addEventListener("click", () => nextCard(-1));
document.getElementById("next-card").addEventListener("click", () => nextCard(1));
document.getElementById("shuffle-cards").addEventListener("click", () => {
  state.flashcards = shuffle(state.flashcards);
  state.cardIndex = 0;
  renderFlashcard();
});
document.getElementById("mark-mastered").addEventListener("click", toggleMastered);
elements.flashcardSet.addEventListener("change", changeFlashcardSet);
elements.flashcardSearch.addEventListener("input", updateFlashcardSearch);
document.getElementById("next-question").addEventListener("click", advanceQuiz);
document.getElementById("reset-quiz").addEventListener("click", resetQuiz);
elements.quizLevel.addEventListener("change", changeQuizLevel);
document.getElementById("next-analogy").addEventListener("click", nextAnalogy);
elements.analogyLevel.addEventListener("change", changeAnalogyLevel);
document.getElementById("reset-match").addEventListener("click", buildMatchBoard);
document.getElementById("start-speed").addEventListener("click", startSpeedRound);
elements.wordbankSearch.addEventListener("input", renderWordBank);

if (elements.refreshLeaderboard) {
  elements.refreshLeaderboard.addEventListener("click", () => {
    renderLeaderboard();
  });
}

if (elements.clearAnalysis) {
  elements.clearAnalysis.addEventListener("click", () => {
    if (confirm("Clear all performance history? This cannot be undone.")) {
      state.performanceHistory = [];
      localStorage.setItem(PERFORMANCE_HISTORY_KEY, JSON.stringify(state.performanceHistory));
      renderAnalysis();
    }
  });
}

elements.modeCards.forEach((button) => {
  button.addEventListener("click", () => {
    window.location.hash = button.dataset.mode;
  });
});

document.querySelector("[data-home]").addEventListener("click", () => {
  window.location.hash = "";
});
elements.usernameForm.addEventListener("submit", saveUsername);
window.addEventListener("hashchange", showScreen);

populateFlashcardSets();
renderFlashcard();
resetQuiz();
renderAnalogy();
buildMatchBoard();
renderWordBank();
renderLeaderboard();
renderAnalysis();
showScreen();
