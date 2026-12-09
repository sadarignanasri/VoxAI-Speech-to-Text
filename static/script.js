
const $ = (id) => document.getElementById(id);

const state = {
  segmentTimer: null,
  uploadChain: Promise.resolve(),
  segmentNumber: 0,
  recording: false,
  finalizing: false,
  recorder: null,
  stream: null,
  chunks: [],
  startedAt: 0,
  elapsedTimer: null,
  elapsed: 0,
  transcript: "",
  detected: new Set(),
  editId: null,
};

const languageNames = {
  en: "English",
  hi: "Hindi",
  kn: "Kannada",
  ta: "Tamil",
  te: "Telugu",
  ml: "Malayalam",
  bn: "Bengali",
  mr: "Marathi",
  gu: "Gujarati",
  pa: "Punjabi",
  ur: "Urdu",
  es: "Spanish",
  fr: "French",
  de: "German",
  ar: "Arabic",
  ja: "Japanese",
  zh: "Chinese",
  pt: "Portuguese",
  ru: "Russian"
};

const nameFor = (code) =>
  languageNames[code] || (code ? code.toUpperCase() : "Unknown");

function toast(message) {
  const node = $("toast");
  if (!node) return;

  node.textContent = message;
  node.classList.add("show");

  setTimeout(() => node.classList.remove("show"), 2800);
}

function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short"
      });
}

/* ---------------- VIEW NAVIGATION ---------------- */

function setView(view) {
  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  const target = $(view + "View");
  if (target) target.classList.add("active");

  document.querySelectorAll(".nav-link").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.view === view
    );
  });

  if ($("pageCrumb")) {
    $("pageCrumb").textContent =
      view === "dashboard"
        ? "Overview"
        : view === "studio"
          ? "Live studio"
          : "Transcription history";
  }

  if (view === "history") loadHistory();
}

document.querySelectorAll("[data-view]").forEach(button => {
  button.addEventListener("click", () => {
    setView(button.dataset.view);
  });
});

document.querySelectorAll("[data-go]").forEach(button => {
  button.addEventListener("click", () => {
    setView(button.dataset.go);
  });
});

/* ---------------- TRANSCRIPTION DISPLAY ---------------- */

function updateTranscriptUI() {
  const text = state.transcript ||
    "Your recognized words will appear here as each audio segment is processed.";

  ["liveTranscript", "studioTranscript"].forEach(id => {
    if ($(id)) $(id).textContent = text;
  });

  const count = state.transcript.trim()
    ? state.transcript.trim().split(/\s+/).length
    : 0;

  if ($("wordCount")) {
    $("wordCount").textContent = count + " words";
  }

  if ($("studioWordCount")) {
    $("studioWordCount").textContent = count + " words";
  }

  const language =
    [...state.detected].map(nameFor).join(", ") ||
    "Awaiting speech";

  if ($("detectedLanguage")) {
    $("detectedLanguage").textContent = language;
  }

  if ($("studioLanguage")) {
    $("studioLanguage").textContent = language;
  }
}

/* ---------------- TIMER ---------------- */

function updateTimer() {
  const seconds = state.elapsed;

  const value =
    `${String(Math.floor(seconds / 60)).padStart(2, "0")}:` +
    `${String(seconds % 60).padStart(2, "0")}`;

  if ($("timer")) $("timer").textContent = value;
  if ($("studioTimer")) $("studioTimer").textContent = value;
}

/* ---------------- RECORDING UI ---------------- */

function setRecordingUI(active, message) {
  $("recordZone")?.classList.toggle("recording", active);
  $("studioRecordZone")?.classList.toggle("recording", active);

  if ($("recordBtn")) $("recordBtn").disabled = active;
  if ($("studioRecordBtn")) $("studioRecordBtn").disabled = active;

  if ($("stopBtn")) $("stopBtn").disabled = !active;
  if ($("studioStopBtn")) $("studioStopBtn").disabled = !active;

  if ($("recordBtnText")) {
    $("recordBtnText").textContent =
      active ? "Recording..." : "Start recording";
  }

  if ($("studioRecordBtnText")) {
    $("studioRecordBtnText").textContent =
      active ? "Recording..." : "Start recording";
  }

  if ($("recordTitle")) {
    $("recordTitle").textContent =
      active ? "Listening to your voice" :
      message || "Ready when you are";
  }

  if ($("studioRecordTitle")) {
    $("studioRecordTitle").textContent =
      active ? "Listening to your voice" :
      message || "Ready to capture";
  }

  if ($("recordSubtitle")) {
    $("recordSubtitle").textContent =
      active
        ? "Your speech is being captured in short segments"
        : "Your microphone is waiting";
  }

  if ($("studioRecordSubtitle")) {
    $("studioRecordSubtitle").textContent =
      active
        ? "Audio segments are being transcribed"
        : "Click below and allow microphone access";
  }
}

/* ---------------- AUDIO SETTINGS ---------------- */

function chooseMimeType() {
  const options = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus"
  ];

  return options.find(type =>
    MediaRecorder.isTypeSupported(type)
  ) || "";
}

/* ---------------- LANGUAGE SELECTION ---------------- */

function selectedLanguage() {
  const languageMap = {
    english: "en",
    hindi: "hi",
    kannada: "kn",
    telugu: "te",
    tamil: "ta",
    malayalam: "ml",
    bengali: "bn",
    marathi: "mr",
    gujarati: "gu",
    punjabi: "pa",
    urdu: "ur",
    spanish: "es",
    french: "fr",
    german: "de",
    arabic: "ar",
    japanese: "ja",
    chinese: "zh",
    portuguese: "pt",
    russian: "ru"
  };

  const selectors = [
    $("languageSelect"),
    $("studioLanguageSelect")
  ];

  for (const select of selectors) {
    if (!select) continue;

    const value = select.value.trim().toLowerCase();

    if (Object.values(languageNames).some(
      name => name.toLowerCase() === value
    )) {
      const entry = Object.entries(languageNames).find(
        ([code, name]) => name.toLowerCase() === value
      );

      if (entry) return entry[0];
    }

    if (languageNames[value]) return value;
    if (languageMap[value]) return languageMap[value];

    const selectedText =
      select.options[select.selectedIndex]?.text
        ?.trim()
        .toLowerCase();

    if (languageMap[selectedText]) {
      return languageMap[selectedText];
    }
  }

  return "";
}

function syncLanguageSelectors(sourceId) {
  const source = $(sourceId);
  if (!source) return;

  const value = source.value;

  ["languageSelect", "studioLanguageSelect"].forEach(id => {
    const select = $(id);

    if (select && select !== source && select.value !== value) {
      select.value = value;
    }
  });
}

["languageSelect", "studioLanguageSelect"].forEach(id => {
  $(id)?.addEventListener("change", () => {
    syncLanguageSelectors(id);
  });
});

/* ---------------- LIVE AUDIO SEGMENTS ---------------- */

function startAudioSegment() {
  if (!state.recording || !state.stream) return;

  const mimeType = chooseMimeType();

  let recorder;

  try {
    recorder = new MediaRecorder(
      state.stream,
      mimeType ? { mimeType } : undefined
    );
  } catch (error) {
    console.error("MediaRecorder creation failed:", error);
    toast("Could not create audio recorder.");
    stopRecording();
    return;
  }

  const chunks = [];

  state.recorder = recorder;

  recorder.ondataavailable = event => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  recorder.onstop = () => {
    const blob = new Blob(chunks, {
      type: recorder.mimeType || mimeType || "audio/webm"
    });

    if (blob.size >= 1200) {
      state.segmentNumber++;

      console.log(
        "Uploading audio segment:",
        state.segmentNumber,
        "Size:",
        blob.size
      );

      // Process each segment in order.
      // This prevents overlapping Whisper jobs and
      // keeps the transcript in the correct order.
      state.uploadChain = state.uploadChain
        .then(() => uploadSegment(blob, selectedLanguage()))
        .catch(error => {
          console.error("Segment transcription failed:", error);
          toast(error.message || "Could not transcribe audio segment.");
        });
    }

    if (state.recording) {
      startAudioSegment();
    } else {
      finishAfterUploads();
    }
  };

  recorder.onerror = event => {
    console.error("MediaRecorder error:", event);
    toast("Recording error occurred.");
    stopRecording();
  };

  try {
    recorder.start();
  } catch (error) {
    console.error("Recorder start failed:", error);
    toast("Could not start audio capture.");
    stopRecording();
    return;
  }

  // Capture audio in short 3-second segments.
  state.segmentTimer = setTimeout(() => {
    if (
      state.recording &&
      recorder.state === "recording"
    ) {
      recorder.stop();
    }
  }, 3000);
}

/* ---------------- FINISH RECORDING ---------------- */

async function finishAfterUploads() {
  if (state.recording) return;

  try {
    await state.uploadChain;
  } catch (error) {
    console.error("Final upload error:", error);
  }

  if (state.finalizing) {
    completeRecording();
  }
}

/* ---------------- START RECORDING ---------------- */

async function startRecording() {
  if (state.recording || state.finalizing) return;

  if (
    !navigator.mediaDevices?.getUserMedia ||
    !window.MediaRecorder
  ) {
    toast("This browser does not support microphone recording.");
    return;
  }

  try {
    state.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });

    state.uploadChain = Promise.resolve();
    state.segmentNumber = 0;
    state.chunks = [];
    state.transcript = "";
    state.detected.clear();
    state.elapsed = 0;
    state.startedAt = Date.now();

    updateTranscriptUI();
    updateTimer();

    state.recording = true;
    state.finalizing = false;

    setRecordingUI(true);

    startAudioSegment();

    state.elapsedTimer = setInterval(() => {
      state.elapsed = Math.floor(
        (Date.now() - state.startedAt) / 1000
      );

      updateTimer();
    }, 500);

    toast("Live transcription started.");

  } catch (error) {
    console.error("Microphone error:", error);

    if (state.stream) {
      state.stream.getTracks().forEach(track => track.stop());
    }

    state.stream = null;
    state.recording = false;
    state.finalizing = false;

    setRecordingUI(false, "Ready when you are");

    toast(
      error.name === "NotAllowedError"
        ? "Microphone permission was denied."
        : "Could not start microphone recording."
    );
  }
}

/* ---------------- SEND AUDIO TO FASTAPI ---------------- */

async function uploadSegment(blob, language) {
  const form = new FormData();

  const extension = blob.type.includes("ogg")
    ? "ogg"
    : "webm";

  form.append("audio", blob, `speech.${extension}`);

  const url = language
    ? `/api/transcribe?language=${encodeURIComponent(language)}`
    : "/api/transcribe";

  const response = await fetch(url, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(60000)
  });

  const result = await response.json().catch(() => ({}));

  console.log("Transcription segment response:", result);

  if (!response.ok) {
    throw new Error(
      result.detail || `Transcription failed (${response.status})`
    );
  }

  if (result.text && result.text.trim()) {
    const newText = result.text.trim();

    state.transcript = state.transcript
      ? state.transcript + " " + newText
      : newText;

    if (result.language) {
      state.detected.add(result.language);
    }

    // Update transcript preview immediately.
    updateTranscriptUI();

    // Refresh dashboard data in the background.
    Promise.all([
      loadStats(),
      loadRecent(),
      loadLanguageOptions()
    ]).catch(console.error);

    console.log("Live transcript updated:", state.transcript);
  } else {
    console.log("No speech detected in this segment.");
  }
}

/* ---------------- STOP RECORDING ---------------- */

function stopRecording() {
  if (!state.recording || state.finalizing) return;

  state.recording = false;
  state.finalizing = true;

  clearInterval(state.elapsedTimer);
  state.elapsedTimer = null;

  clearTimeout(state.segmentTimer);
  state.segmentTimer = null;

  if ($("stopBtn")) $("stopBtn").disabled = true;
  if ($("studioStopBtn")) $("studioStopBtn").disabled = true;
  if ($("recordBtn")) $("recordBtn").disabled = true;
  if ($("studioRecordBtn")) $("studioRecordBtn").disabled = true;

  if ($("recordTitle")) {
    $("recordTitle").textContent = "Finishing transcription...";
  }

  if ($("studioRecordTitle")) {
    $("studioRecordTitle").textContent = "Finishing transcription...";
  }

  if ($("recordSubtitle")) {
    $("recordSubtitle").textContent = "Saving the final audio segment...";
  }

  if ($("studioRecordSubtitle")) {
    $("studioRecordSubtitle").textContent = "Saving the final audio segment...";
  }

  if (
    state.recorder &&
    state.recorder.state !== "inactive"
  ) {
    state.recorder.stop();
  } else {
    finishAfterUploads();
  }
}

/* ---------------- COMPLETE RECORDING ---------------- */

function completeRecording() {
  clearInterval(state.elapsedTimer);
  clearTimeout(state.segmentTimer);

  state.elapsedTimer = null;
  state.segmentTimer = null;

  if (state.stream) {
    state.stream.getTracks().forEach(track => {
      track.stop();
    });
  }

  state.stream = null;
  state.recorder = null;
  state.chunks = [];

  state.recording = false;
  state.finalizing = false;

  setRecordingUI(
    false,
    state.transcript
      ? "Transcription complete"
      : "Ready when you are"
  );

  updateTimer();
  updateTranscriptUI();

  loadStats();
  loadRecent();
  loadHistory();
}

/* ---------------- RECORDING BUTTONS ---------------- */

["recordBtn", "studioRecordBtn"].forEach(id => {
  $(id)?.addEventListener("click", startRecording);
});

["stopBtn", "studioStopBtn"].forEach(id => {
  $(id)?.addEventListener("click", stopRecording);
});

/* ---------------- COPY TRANSCRIPT ---------------- */

function copyTranscript() {
  if (!state.transcript) {
    return toast("There is no transcript to copy yet.");
  }

  navigator.clipboard.writeText(state.transcript)
    .then(() => toast("Transcript copied to clipboard."))
    .catch(() => toast("Clipboard access is unavailable in this browser."));
}

$("copyBtn")?.addEventListener("click", copyTranscript);
$("studioCopyBtn")?.addEventListener("click", copyTranscript);

/* ---------------- DASHBOARD STATS ---------------- */

async function loadStats() {
  try {
    const response = await fetch("/api/stats");

    if (!response.ok) throw new Error("Stats request failed");

    const stats = await response.json();

    if ($("totalStat")) {
      $("totalStat").textContent = stats.total_transcriptions;
    }

    if ($("languageStat")) {
      $("languageStat").textContent = stats.languages_detected;
    }

  } catch (error) {
    console.error("Stats loading error:", error);

    if ($("totalStat")) $("totalStat").textContent = "—";
    if ($("languageStat")) $("languageStat").textContent = "—";
  }
}

/* ---------------- RECENT TRANSCRIPTIONS ---------------- */

async function loadRecent() {
  try {
    const response = await fetch("/api/transcriptions?limit=4");

    if (!response.ok) throw new Error("Recent records request failed");

    const records = await response.json();

    if (!$("recentList")) return;

    $("recentList").innerHTML = records.length
      ? records.map(item => `
          <div class="recent-item">
            <p>${escapeText(item.text)}</p>
            <small>
              ${escapeText(nameFor(item.language))}
              ·
              ${escapeText(formatDate(item.created_at))}
            </small>
          </div>
        `).join("")
      : `
          <div class="empty-state">
            No saved transcriptions yet. Start your first recording.
          </div>
        `;

  } catch (error) {
    console.error("Recent loading error:", error);

    if ($("recentList")) {
      $("recentList").innerHTML = `
        <div class="empty-state">
          Could not load recent transcriptions.
        </div>
      `;
    }
  }
}

/* ---------------- LANGUAGE OPTIONS ---------------- */

async function loadLanguageOptions() {
  try {
    const response = await fetch("/api/languages");

    if (!response.ok) throw new Error("Language request failed");

    const data = await response.json();
    const select = $("languageFilter");

    if (!select) return;

    const current = select.value;

    select.innerHTML =
      '<option value="all">All languages</option>' +
      data.languages.map(code => `
        <option value="${escapeText(code)}">
          ${escapeText(nameFor(code))}
        </option>
      `).join("");

    select.value = data.languages.includes(current)
      ? current
      : "all";

  } catch (error) {
    console.error("Language options error:", error);
  }
}

/* ---------------- TRANSCRIPTION HISTORY ---------------- */

async function loadHistory() {
  const searchInput = $("searchInput");
  const languageFilter = $("languageFilter");

  if (!searchInput || !languageFilter || !$("historyBody")) {
    return;
  }

  const q = searchInput.value.trim();
  const language = languageFilter.value;

  const params = new URLSearchParams({
    q,
    language,
    limit: "500"
  });

  try {
    const response = await fetch(
      "/api/transcriptions?" + params
    );

    if (!response.ok) throw new Error("History request failed");

    const records = await response.json();

    if ($("historyCount")) {
      $("historyCount").textContent =
        `${records.length} record${records.length === 1 ? "" : "s"}`;
    }

    $("historyBody").innerHTML = records.length
      ? records.map(item => `
          <tr>
            <td>
              <div class="transcript-cell" title="${escapeText(item.text)}">
                ${escapeText(item.text)}
              </div>
            </td>

            <td>
              <span class="lang-pill">
                ${escapeText(nameFor(item.language))}
              </span>
            </td>

            <td>${escapeText(formatDate(item.created_at))}</td>

            <td>
              <div class="row-actions">
                <button class="small-action" data-edit="${item.id}">
                  Edit
                </button>

                <button class="small-action" data-export="${item.id}">
                  TXT ↓
                </button>

                <button class="small-action danger" data-delete="${item.id}">
                  Delete
                </button>
              </div>
            </td>
          </tr>
        `).join("")
      : `
          <tr>
            <td colspan="4" class="empty-state">
              No transcriptions match your search.
            </td>
          </tr>
        `;

    await loadLanguageOptions();

  } catch (error) {
    console.error("History loading error:", error);

    $("historyBody").innerHTML = `
      <tr>
        <td colspan="4" class="empty-state">
          Could not load history. Check that the API is running.
        </td>
      </tr>
    `;
  }
}

/* ---------------- HISTORY SEARCH ---------------- */

let searchDebounce;

$("searchInput")?.addEventListener("input", () => {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(loadHistory, 250);
});

$("languageFilter")?.addEventListener("change", loadHistory);
$("historyRefresh")?.addEventListener("click", loadHistory);

$("refreshBtn")?.addEventListener("click", () => {
  loadStats();
  loadRecent();
  loadHistory();
  toast("Workspace refreshed.");
});

/* ---------------- EDIT / DELETE / EXPORT ---------------- */

$("historyBody")?.addEventListener("click", async event => {
  const edit = event.target.closest("[data-edit]");
  const del = event.target.closest("[data-delete]");
  const exp = event.target.closest("[data-export]");

  if (edit) {
    const id = edit.dataset.edit;

    try {
      const response = await fetch(`/api/transcriptions/${id}`);

      if (!response.ok) throw new Error();

      const record = await response.json();

      state.editId = record.id;

      $("editText").value = record.text;
      $("editModal").classList.add("open");
      $("editModal").setAttribute("aria-hidden", "false");

    } catch (error) {
      console.error(error);
      toast("Could not open this transcription.");
    }
  }

  if (del) {
    const id = del.dataset.delete;

    if (!confirm("Permanently delete this transcription?")) {
      return;
    }

    try {
      const response = await fetch(
        `/api/transcriptions/${id}`,
        { method: "DELETE" }
      );

      if (response.ok) {
        toast("Transcription deleted.");
        loadHistory();
        loadStats();
        loadRecent();
      } else {
        toast("Delete failed.");
      }

    } catch (error) {
      console.error(error);
      toast("Delete request failed.");
    }
  }

  if (exp) {
    window.location.href =
      `/api/transcriptions/${exp.dataset.export}/export`;
  }
});

/* ---------------- EDIT MODAL ---------------- */

function closeModal() {
  $("editModal")?.classList.remove("open");
  $("editModal")?.setAttribute("aria-hidden", "true");

  state.editId = null;
}

$("closeModal")?.addEventListener("click", closeModal);
$("cancelEdit")?.addEventListener("click", closeModal);

$("editModal")?.addEventListener("click", event => {
  if (event.target === $("editModal")) {
    closeModal();
  }
});

/* ---------------- SAVE EDITED TRANSCRIPTION ---------------- */

$("saveEdit")?.addEventListener("click", async () => {
  const text = $("editText")?.value.trim();

  if (!text) {
    return toast("Transcription cannot be empty.");
  }

  if (!state.editId) {
    return toast("No transcription selected.");
  }

  try {
    const response = await fetch(
      `/api/transcriptions/${state.editId}`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ text })
      }
    );

    if (response.ok) {
      closeModal();
      toast("Changes saved.");

      loadHistory();
      loadStats();
      loadRecent();

    } else {
      const result = await response.json();
      toast(result.detail || "Update failed.");
    }

  } catch (error) {
    console.error(error);
    toast("Could not save changes.");
  }
});

/* ---------------- INITIALIZE APPLICATION ---------------- */

async function initialize() {
  await Promise.all([
    loadStats(),
    loadRecent(),
    loadLanguageOptions(),
    loadHistory()
  ]);

  try {
    const health = await fetch("/api/health");

    if (!health.ok) throw new Error();

  } catch (error) {
    console.error("API health check failed:", error);
    toast("Database connection needs attention.");
  }
}

initialize();
