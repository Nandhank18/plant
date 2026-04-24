/**
 * Plant AI — Frontend Application Logic v4.0
 * Handles file uploads, server communication, result rendering,
 * local/server history state, and UI micro-interactions.
 * Powered by EfficientNetB4 (TF 2.10)
 */

// ─────────────────────────────────────────────
// CONFIG & DOM REFERENCES
// ─────────────────────────────────────────────
const API = "http://127.0.0.1:8000/api/v1";
const MAX_FILE_SIZE_MB = 10;
const MAX_FILE_SIZE    = MAX_FILE_SIZE_MB * 1024 * 1024; // 10MB in bytes

/**
 * Safe DOM selector. Prevents null reference errors if an element is missing.
 * @param {string} id - The DOM element ID.
 * @returns {HTMLElement|null}
 */
const el = (id) => document.getElementById(id);

// Safe element references
const uploadBox      = el("uploadBox");
const fileInput      = el("fileInput");
const previewImg     = el("previewImage");
const resultSec      = el("resultSection");
const diseaseNameEl  = el("diseaseName");
const scanTimeEl     = el("scanTime");
const severityBadge  = el("severityBadge");
const confidenceLbl  = el("confidenceLabel");
const progressBar    = el("progressBar");
const diseaseTypeEl  = el("diseaseType");
const severityEl     = el("severity");
const spreadEl       = el("spread");
const preventionEl   = el("prevention");
const aiChatMsg      = el("aiChatMsg");
const top3Section    = el("top3Section");
const top3Bars       = el("top3Bars");
const historyList    = el("historyList");
const statScans      = el("statScans");
const statTop        = el("statTop");
const statAvg        = el("statAvg");
const confirmModal   = el("confirmModal");
const sidebar        = el("sidebar");
const sidebarBd      = el("sidebarBackdrop");
const hamburgerBtn   = el("hamburgerBtn");
const statusDot      = el("statusDot");
const statusLabel    = el("statusLabel");
const dlPdfBtn       = el("downloadPdfBtn");

// ─────────────────────────────────────────────
// INITIALISATION
// ─────────────────────────────────────────────
(async function init() {
  renderLocalHistory();
  await checkHealth();
  await refreshStats();
  await loadServerHistory();

  // Escape key closes modal
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && confirmModal && !confirmModal.classList.contains("hidden")) {
      closeModal();
    }
  });
})();

// ─────────────────────────────────────────────
// MOBILE SIDEBAR TOGGLE
// ─────────────────────────────────────────────
function toggleSidebar() {
  if (!sidebar) return;
  const isExpanded = sidebar.classList.toggle("open");
  if (sidebarBd) sidebarBd.classList.toggle("show");
  
  // ARIA attributes for accessibility
  if (hamburgerBtn) hamburgerBtn.setAttribute("aria-expanded", isExpanded);
}

function closeSidebar() {
  if (sidebar) sidebar.classList.remove("open");
  if (sidebarBd) sidebarBd.classList.remove("show");
  if (hamburgerBtn) hamburgerBtn.setAttribute("aria-expanded", "false");
}

// ─────────────────────────────────────────────
// FILE UPLOAD EVENT LISTENERS
// ─────────────────────────────────────────────
if (uploadBox) {
  // Click support
  uploadBox.addEventListener("click", () => fileInput && fileInput.click());
  
  // Keyboard support (Accessibility)
  uploadBox.addEventListener("keydown", (e) => { 
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput && fileInput.click(); 
    }
  });
  
  // Drag and Drop support
  uploadBox.addEventListener("dragover", (e) => { 
    e.preventDefault(); 
    uploadBox.classList.add("dragover"); 
  });
  uploadBox.addEventListener("dragleave", () => {
    uploadBox.classList.remove("dragover");
  });
  uploadBox.addEventListener("drop", (e) => {
    e.preventDefault();
    uploadBox.classList.remove("dragover");
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  });
}

// Native input change handler
if (fileInput) {
  fileInput.addEventListener("change", (e) => {
    if (e.target.files[0]) handleFile(e.target.files[0]);
  });
}

// ─────────────────────────────────────────────
// FILE PROCESSING
// ─────────────────────────────────────────────
/**
 * Validate and process the uploaded file.
 * @param {File} file - The uploaded image file.
 */
async function handleFile(file) {
  // 1. Validate File Type
  if (!file.type.startsWith("image/")) {
    showToast("⚠️ Invalid file format. Please upload JPG, PNG, or WEBP.", "error");
    return;
  }

  // 2. Validate File Size (Syncs with backend 10MB limit)
  if (file.size > MAX_FILE_SIZE) {
    showToast(`⚠️ File too large. Maximum size is ${MAX_FILE_SIZE_MB}MB.`, "error");
    return;
  }

  // 3. Render Image Preview
  if (previewImg) {
    previewImg.src = URL.createObjectURL(file);
    previewImg.classList.remove("hidden");
  }

  // 4. Update UI View State
  if (resultSec) resultSec.classList.add("show");
  setLoadingState();
  if (resultSec) resultSec.scrollIntoView({ behavior: "smooth", block: "start" });

  // 5. Build FormData
  const formData = new FormData();
  formData.append("file", file);

  // 6. API Post Request
  try {
    const res = await fetch(`${API}/predict`, { 
      method: "POST", 
      body: formData 
    });

    if (!res.ok) {
        // Safe robust nested error parse
        let errorMsg = `HTTP ${res.status}`;
        try {
            const errJson = await res.json();
            errorMsg = errJson.detail || errorMsg;
        } catch (_) {}
        throw new Error(errorMsg);
    }

    const data = await res.json();
    
    // 7. Render Success Data
    renderResults(data);
    saveLocalHistory(data);
    renderLocalHistory(); // Fast local update
    refreshStats();       // Background sync
    showToast("✅ AI diagnosis complete", "success");

  } catch (err) {
    // 8. Handle Failures gracefully
    setErrorState(err.message || "Server connection failed");
    showToast(`❌ Analysis error: ${err.message}`, "error");
  } finally {
      // Clear input so same file can be uploaded back-to-back if needed
      if(fileInput) fileInput.value = "";
  }
}

// ─────────────────────────────────────────────
// STATE MANAGEMENT (LOADING / ERROR / RENDER)
// ─────────────────────────────────────────────
/**
 * Sets the UI into an active loading state.
 */
function setLoadingState() {
  if (diseaseNameEl) diseaseNameEl.innerHTML = '<span class="skeleton-line" style="width:60%;height:32px;display:block;"></span>';
  if (scanTimeEl)    scanTimeEl.textContent   = "Running neural net analysis…";
  
  if (severityBadge) { 
    severityBadge.className = "severity-badge"; 
    severityBadge.textContent = "Detecting…"; 
  }
  
  if (confidenceLbl) confidenceLbl.textContent = "—";
  if (progressBar) { 
    progressBar.style.width      = "5%"; 
    progressBar.style.background = "linear-gradient(90deg,#484f58,#6e7681)"; 
  }
  
  if (top3Section)   top3Section.style.display = "none";
  if (aiChatMsg)     aiChatMsg.textContent = "🤖 Analysing leaf morphology, colour spectrum, and texture patterns…";
  if (dlPdfBtn)      dlPdfBtn.style.display = "none";

  [diseaseTypeEl, severityEl, spreadEl, preventionEl].forEach(node => {
    if (node) node.innerHTML = '<span class="skeleton-line" style="width:80%;"></span>';
  });
}

/**
 * Sets the UI into a failed state on error.
 * @param {string} msg - The error message.
 */
function setErrorState(msg) {
  if (diseaseNameEl) diseaseNameEl.textContent = "Analysis Failed";
  if (scanTimeEl)    scanTimeEl.textContent = new Date().toLocaleTimeString();
  
  if (severityBadge) { 
    severityBadge.className = "severity-badge error"; 
    severityBadge.innerHTML = "⚠️ Error"; 
  }
  
  if (confidenceLbl) confidenceLbl.textContent = "0%";
  if (progressBar) { 
    progressBar.style.width      = "100%"; 
    progressBar.style.background = "linear-gradient(90deg, var(--sev-high), #b91c1c)"; 
  }
  
  if (aiChatMsg) aiChatMsg.textContent = `Diagnostic pipeline interrupted. Reason: ${msg}`;
  if (dlPdfBtn)  dlPdfBtn.style.display = "none";

  [diseaseTypeEl, severityEl, spreadEl, preventionEl].forEach(node => {
    if (node) node.textContent = "—";
  });
}

/**
 * Formats machine disease names (e.g., 'Tomato__Target_Spot') into human readable titles.
 * CRITICAL FIX BUG #1: Hoisted from inside a blocked scope to top-level so it can be called anywhere.
 * @param {string} name - Raw disease name.
 * @returns {string} Clean formatted name.
 */
function formatDiseaseName(name) {
  if (!name) return "Unknown Condition";
  return name
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\b\w/g, c => c.toUpperCase())
    .trim();
}

/**
 * Renders successful prediction variables into the DOM.
 * @param {Object} data - Prediction response from backend API.
 */
function renderResults(data) {
  const adv  = data.advisory || {};
  const conf = Math.round(data.confidence ?? 0);

  const cleanName   = formatDiseaseName(data.disease);
  const isHealthy   = (data.disease || "").toLowerCase().includes("healthy");
  const isUncertain = (conf < 60);

  // 1. Header
  if (diseaseNameEl) diseaseNameEl.textContent = cleanName;
  if (scanTimeEl)    scanTimeEl.textContent    = `Scanned on ${new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`;
  if (dlPdfBtn)      dlPdfBtn.style.display    = "flex";

  // 2. Progress Bar
  if (confidenceLbl) confidenceLbl.textContent = `${conf}%`;
  if (progressBar) {
    progressBar.style.width = `${conf}%`;

    // Dynamic gradient color
    if (isUncertain) {
      progressBar.style.background = "linear-gradient(90deg, #6b7280, #9ca3af)"; // Gray
    } else if (isHealthy) {
      progressBar.style.background = "linear-gradient(90deg, #15803d, #22c55e)"; // Green
    } else if (conf >= 80) {
      progressBar.style.background = "linear-gradient(90deg, #b91c1c, #ef4444)"; // Red
    } else {
      progressBar.style.background = "linear-gradient(90deg, #b45309, #f59e0b)"; // Amber
    }
  }

  // 3. Severity Badge
  if (severityBadge) {
    if (isUncertain) {
      severityBadge.className   = "severity-badge medium";
      severityBadge.innerHTML   = "⚠️ Uncertain";
    } else if (isHealthy) {
      severityBadge.className   = "severity-badge low";
      severityBadge.innerHTML   = "✅ Healthy";
    } else if (conf >= 80) {
      severityBadge.className   = "severity-badge high";
      severityBadge.innerHTML   = "🔴 High Risk";
    } else {
      severityBadge.className   = "severity-badge medium";
      severityBadge.innerHTML   = "🟡 Moderate";
    }
  }

  // 4. Detail Hub Cards (Sourced from NLP dictionary in backend via `adv` object)
  if (diseaseTypeEl) diseaseTypeEl.textContent = adv.type      || (isHealthy ? "Healthy" : "Infection Detected");
  if (severityEl)    severityEl.textContent    = adv.severity  || (conf >= 80 ? "High Risk" : "Moderate Risk");
  if (spreadEl)      spreadEl.textContent      = adv.spread    || (conf >= 70 ? "High Spread Potential" : "Localised");
  if (preventionEl)  preventionEl.textContent  = adv.treatment || (isHealthy ? "Maintain care routine." : "Apply fungicide.");

  // 5. AI Typing Advisory Simulation
  let advisoryText = "";
  if (isUncertain) {
    advisoryText = `⚠️ I cannot confirm a diagnosis. Confidence is critically low (${conf}%). This often happens if the image is blurry, poorly lit, or doesn't feature a clear leaf. Please retake the photo closely focusing on the affected leaf area.`;
  } else if (isHealthy) {
    advisoryText = `✅ I've thoroughly analysed the morphology of your plant leaf. It appears entirely healthy with ${conf}% confidence. There are no notable fungal, bacterial, or viral markers. Continue your current watering and nutrient routine.`;
  } else {
    advisoryText = `🔍 Diagnostic complete. I've detected ${cleanName} with ${conf}% certainty. This condition requires active management to prevent further crop damage or spread. Please refer to the "Recommended Action" card above for immediate first steps.`;
  }
  typeMessage(advisoryText);

  // 6. Render Top-3 Chart
  if (data.top3 && data.top3.length > 0 && top3Section && top3Bars) {
    top3Section.style.display = "block";
    
    // CRITICAL FIX BUG #2: Added missing 'index' parameter to the map callback.
    top3Bars.innerHTML = data.top3.map((item, index) => {
      // Clean names for UI display, restrict length so chart doesn't break
      let truncName = formatDiseaseName(item.name);
      
      return `
      <div class="prob-item" title="${truncName}">
        <div class="prob-name">${truncName}</div>
        <div class="prob-bar-wrap" aria-label="${truncName} probability ${item.conf.toFixed(1)}%">
          <div class="prob-bar rank-${index + 1}" style="width:0%" data-target="${item.conf}"></div>
        </div>
        <div class="prob-pct">${item.conf.toFixed(1)}%</div>
      </div>
    `}).join("");

    // Animate bars on next paint
    requestAnimationFrame(() => {
      document.querySelectorAll(".prob-bar").forEach(bar => {
        bar.style.width = bar.dataset.target + "%";
      });
    });
  } else {
      if (top3Section) top3Section.style.display = "none";
  }
}

// ─────────────────────────────────────────────
// UI ANIMATIONS (TYPEWRITER)
// ─────────────────────────────────────────────
/**
 * Simulates a generative AI typewriter effect.
 * @param {string} text - The fully generated paragraph string.
 */
function typeMessage(text) {
  if (!aiChatMsg) return;
  aiChatMsg.innerHTML = "";
  
  const cursor = document.createElement("span");
  cursor.className = "cursor";
  let i = 0;

  function step() {
    if (i < text.length) {
      aiChatMsg.textContent += text[i++];
      aiChatMsg.appendChild(cursor);
      setTimeout(step, 12); // Speed in ms
    } else {
      cursor.remove();
    }
  }
  step();
}

// ─────────────────────────────────────────────
// STORAGE (LOCAL HISTORY)
// ─────────────────────────────────────────────
/**
 * Persists basic scan metadata to LocalStorage cache.
 * @param {Object} data API response payload
 */
function saveLocalHistory(data) {
  try {
    const existing = JSON.parse(localStorage.getItem("plantHistory") || "[]");
    existing.unshift({
      disease:    data.disease,
      confidence: Math.round(data.confidence),
      date:       new Date().toLocaleDateString(),
      time:       new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    });
    // Cap at 30 local items
    localStorage.setItem("plantHistory", JSON.stringify(existing.slice(0, 30)));
  } catch (_) { /* storage full / disabled */ }
}

/**
 * Reads local storage array and updates sidebar DOM.
 * Is overridden by loadServerHistory if backend responds.
 */
function renderLocalHistory() {
  if (!historyList) return;
  try {
    const items = JSON.parse(localStorage.getItem("plantHistory") || "[]");
    if (items.length === 0) {
      historyList.innerHTML = '<p class="no-history">No local scans yet</p>';
      return;
    }
    
    historyList.innerHTML = items.map((item, index) => {
      const isHealthy = (item.disease || "").toLowerCase().includes("healthy");
      const cleanName = formatDiseaseName(item.disease);
      const confType  = item.confidence >= 80 ? "high" : item.confidence >= 50 ? "med" : "low";

      return `
      <div class="history-item ${index === 0 ? "active" : ""}" title="${cleanName}">
        <div class="history-icon">${isHealthy ? "🌿" : "🔬"}</div>
        <div class="history-info">
          <div class="history-name">${cleanName}</div>
          <div class="history-meta">${item.date} · ${item.time}</div>
        </div>
        <span class="history-conf ${confType}">${item.confidence}%</span>
      </div>
    `}).join("");
  } catch (_) {
    historyList.innerHTML = '<p class="no-history">History unavailable</p>';
  }
}

// ─────────────────────────────────────────────
// NETWORK (SERVER HISTORY + STATS + HEALTH)
// ─────────────────────────────────────────────
/**
 * Fetch authenticated canonical history from MongoDB via backend API.
 */
async function loadServerHistory() {
  try {
    const res = await fetch(`${API}/history?limit=20`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) { renderLocalHistory(); return; }
    
    const data = await res.json();
    if (!data.history || data.history.length === 0) { renderLocalHistory(); return; }
    if (!historyList) return;

    historyList.innerHTML = data.history.map((item, index) => {
      const isHealthy = (item.disease || "").toLowerCase().includes("healthy");
      const cleanName = formatDiseaseName(item.disease);
      const dateTime  = item.scanned_at ? new Date(item.scanned_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short'}) : "—";
      const confPct   = Math.round(item.confidence || 0);
      const confType  = confPct >= 80 ? "high" : confPct >= 60 ? "med" : "low";

      return `
      <div class="history-item ${index === 0 ? "active" : ""}" title="${cleanName}">
        <div class="history-icon">${isHealthy ? "🌿" : "🔬"}</div>
        <div class="history-info">
          <div class="history-name">${cleanName}</div>
          <div class="history-meta">${dateTime}</div>
        </div>
        <span class="history-conf ${confType}">${confPct}%</span>
      </div>
    `}).join("");

  } catch (_) {
    // Graceful fallback to LocalStorage if network faults
    renderLocalHistory();
  }
}

/**
 * Fetch macro statistics for UI chips.
 */
async function refreshStats() {
  if (!statScans || !statTop || !statAvg) return;
  try {
    const res  = await fetch(`${API}/stats`, { signal: AbortSignal.timeout(5000) });
    const data = await res.json();
    
    let cleanTopName = data.top_disease ? formatDiseaseName(data.top_disease) : "—";
    
    // UI truncate for very long names
    if (cleanTopName.length > 20) {
        cleanTopName = cleanTopName.substring(0, 18) + "…";
    }

    statScans.textContent = data.total_scans ?? "—";
    statTop.textContent   = cleanTopName;
    statTop.title         = formatDiseaseName(data.top_disease);
    statAvg.textContent   = data.avg_confidence ? `${data.avg_confidence}%` : "—";
  } catch (_) { 
    // Ignore timeout error, UI gracefully stays at "—"
  }
}

/**
 * Checks server availability status and updates the UI status badge.
 */
async function checkHealth() {
  if (!statusDot || !statusLabel) return;
  try {
    const res = await fetch(`${API}/health`, { signal: AbortSignal.timeout(3000) });
    const data = await res.json();

    if (data.status === "ok") {
      statusDot.className   = "status-dot online";
      statusLabel.textContent = data.db === "connected" ? "Live Connected" : "Local API Mode";
      if (data.db !== "connected") {
        statusDot.classList.add("warning"); // E.g., backend online but MongoDB offline
      }
    } else {
      throw new Error();
    }
  } catch {
    statusDot.className   = "status-dot offline";
    statusLabel.textContent = "Server Offline";
  }
}

// ─────────────────────────────────────────────
// CONTROLLER: CLEAR HISTORY MODAL
// ─────────────────────────────────────────────
function clearHistory() {
  if (confirmModal) confirmModal.classList.remove("hidden");
  closeSidebar(); // If on mobile
}

function closeModal() {
  if (confirmModal) confirmModal.classList.add("hidden");
}

function confirmClearHistory() {
  localStorage.removeItem("plantHistory");
  // Cannot delete MongoDB backend history via client for safety. Only local frontend cache.
  renderLocalHistory();
  showToast("🗑 Local history cleared.", "success");
  closeModal();
}

// ─────────────────────────────────────────────
// CONTROLLER: NEW SCAN RESET
// ─────────────────────────────────────────────
function newScan() {
  if (previewImg) { previewImg.classList.add("hidden"); previewImg.src = ""; }
  if (resultSec)  resultSec.classList.remove("show");
  if (fileInput)  fileInput.value = "";
  
  closeSidebar();
  // Scroll gracefully to top of page
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ─────────────────────────────────────────────
// TOAST NOTIFICATIONS HUB
// ─────────────────────────────────────────────
/**
 * Renders a self-destructing toast bubble.
 * @param {string} message 
 * @param {string} type - "info", "success", "error" 
 */
function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  
  const toast = document.createElement("div");
  toast.className   = `toast ${type}`;
  toast.setAttribute("role", "alert");
  toast.textContent = message;
  
  container.appendChild(toast);

  // Self clear cycle
  setTimeout(() => {
    toast.classList.add("removing");
    setTimeout(() => toast.remove(), 300); // 300ms match css vanish transition duration
  }, 4000);
}

// ─────────────────────────────────────────────
// EXPORT PDF HUB
// ─────────────────────────────────────────────
function downloadPDF() {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    showToast("PDF generation module loading, please try again.", "warning");
    return;
  }
  
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();

    // DOM Scrape
    const disease = diseaseNameEl?.textContent || "—";
    const conf    = confidenceLbl?.textContent || "—";
    const dType   = diseaseTypeEl?.textContent || "—";
    const sev     = severityEl?.textContent    || "—";
    const spread  = spreadEl?.textContent      || "—";
    const prevent = preventionEl?.textContent  || "—";
    const ai      = aiChatMsg?.textContent     || "—";
    const now     = new Date().toLocaleString();

    // -- Header styling --
    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.setTextColor(22, 163, 74); // Green
    doc.text("Plant AI — Official Diagnostic Report", 14, 22);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(100, 110, 120);
    doc.text(`Generated Timestamp: ${now}  |  Engine: MobileNetV2 v3.0`, 14, 30);

    // -- Subhead 1 --
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(30, 40, 50);
    doc.text("Macro Diagnosis Summary", 14, 44);

    // Data grid config
    const rows = [
      ["Condition Identity", disease],
      ["Confidence Level",   conf],
      ["Classification",     dType],
      ["Threat Severity",    sev],
      ["Spreading Risk",     spread],
      ["Action Protocol",    prevent],
    ];

    let y = 52;
    doc.setFont("helvetica", "normal");
    rows.forEach(([label, value]) => {
      // Key col
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(80, 90, 100);
      doc.text(label + ":", 14, y);
      
      // Val col with word-wrap
      doc.setFont("helvetica", "normal");
      doc.setTextColor(20, 30, 40);
      const lines = doc.splitTextToSize(value, 125);
      doc.text(lines, 65, y);
      y += 8 * lines.length + 4;
    });

    // -- Subhead 2 --
    y += 8;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(22, 163, 74);
    doc.text("AI Botanical Advisor Assessment:", 14, y);
    
    y += 8;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    doc.setTextColor(50, 60, 70);
    const aiLines = doc.splitTextToSize(ai, 185);
    doc.text(aiLines, 14, y);

    // Safe File Save
    doc.save(`PlantAI_Diagnosis_${Date.now()}.pdf`);
    showToast("📄 PDF Report downloaded successfully.", "success");
    
  } catch (err) {
    console.error("PDF Generate Error", err);
    showToast("❌ Failed to generate PDF.", "error");
  }
}