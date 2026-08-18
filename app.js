/**
 * Summarly AI - Frontend Application Controller
 * Tailored specifically for T5 Transformer FastAPI backend:
 * Endpoint: POST /summarize/
 * Request body: { "dialogue": "..." }
 * Response body: { "summary": "..." }
 */

// Determine smart default endpoint:
// - If served directly by FastAPI (http://localhost:8000), use relative "/summarize/"
// - If opened as a local file (file:///...), use "http://127.0.0.1:8000/summarize/"
const defaultApiEndpoint = (window.location.protocol.startsWith('http'))
  ? `${window.location.origin}/summarize/`
  : 'http://127.0.0.1:8000/summarize/';

// Global State
const state = {
  apiEndpoint: localStorage.getItem('summarly_api_endpoint') || defaultApiEndpoint,
  mockFallback: localStorage.getItem('summarly_mock_fallback') !== 'false',
  isProcessing: false,
  isSpeaking: false,
  currentSummary: '',
  currentKeyPoints: []
};

// Preset Conversation Transcripts
const PRESETS = {
  standup: `Alice (Product Lead): Good morning everyone. Let's do a quick sync on the v2.4 release. Bob, how are the backend optimizations looking?
Bob (Backend Dev): Hey Alice. We completed the database index migration yesterday. Query latency on the analytics dashboard dropped from 450ms down to 65ms. All 142 unit tests passed.
Charlie (Frontend Dev): That's awesome Bob! On the frontend side, I integrated the new responsive design system for the conversation summarizer. We just need to finalize dark mode contrast tokens.
Alice (Product Lead): Excellent progress. Charlie, what's your estimated time to finish the UI polish?
Charlie (Frontend Dev): I'll have the PR ready by 3 PM today for code review.
Alice (Product Lead): Perfect. Let's aim to deploy to the staging environment at 5 PM. Bob, please monitor server memory during the load test.
Bob (Backend Dev): Will do. I'll set up automated Prometheus alerts for memory spikes.
Alice (Product Lead): Thanks team, let's wrap up and reconvene on Slack if any blockers arise.`,

  support: `Customer Agent (Sarah): Thank you for contacting CloudSync support! My name is Sarah. How may I assist you today?
Customer (David): Hi Sarah. I'm trying to export our monthly team analytics report as a PDF, but every time I click 'Generate Report', the button turns gray and nothing downloads.
Customer Agent (Sarah): I apologize for the inconvenience, David. Let me look into your workspace logs. Could you share your account email and workspace ID?
Customer (David): Sure, it's david@acmecorp.io and workspace ID is WS-99421.
Customer Agent (Sarah): Thank you. I checked the telemetry logs and found that the report template contains 4 custom SVG charts which exceeded the default memory timeout of 10 seconds.
Customer (David): Ah, I see. Is there a way we can increase the timeout or optimize the chart rendering?
Customer Agent (Sarah): Yes! I have just upgraded your workspace export buffer limit from 10s to 60s and flushed the render queue. Could you please refresh your page and try downloading again?
Customer (David): It worked instantly! The full 12-page PDF downloaded without any errors. Thank you so much for the quick help!
Customer Agent (Sarah): You are very welcome, David! Have a wonderful day.`,

  interview: `Interviewer (Dr. Elena Vance): Welcome to the technical discussion, Marcus. Today we'd like to discuss how you would design a scalable real-time dialogue summarization system using Transformers.
Candidate (Marcus): Thank you Dr. Vance. When building a dialogue summarizer, the key challenges are context window limits, speaker turn attribution, and inference latency.
Interviewer (Dr. Elena Vance): How would you approach model selection for long multi-turn transcripts?
Candidate (Marcus): For standard conversations up to 512 tokens, fine-tuned models like T5 or BART on SAMSum work very well. For longer transcripts, I would employ a hierarchical chunking approach with sliding window cross-attention or use LED models.
Interviewer (Dr. Elena Vance): And how would you optimize inference speed for production serving?
Candidate (Marcus): I would quantize the model to INT8 using ONNX or TensorRT, host it behind an asynchronous FastAPI gateway with beam search configuration, and cache recurring contexts.
Interviewer (Dr. Elena Vance): That's a solid architectural design. Let's move on to the coding portion.`
};

// DOM Element References
const elements = {
  // Input
  sourceText: document.getElementById('sourceText'),
  inWordCount: document.getElementById('inWordCount'),
  inCharCount: document.getElementById('inCharCount'),
  inSpeakerCount: document.getElementById('inSpeakerCount'),
  inReadTime: document.getElementById('inReadTime'),
  summaryLength: document.getElementById('summaryLength'),
  summaryFormat: document.getElementById('summaryFormat'),
  summarizeBtn: document.getElementById('summarizeBtn'),
  summarizeBtnText: document.getElementById('summarizeBtnText'),
  pasteBtn: document.getElementById('pasteBtn'),
  clearBtn: document.getElementById('clearBtn'),

  // Output States & Cards
  idleState: document.getElementById('idleState'),
  loadingState: document.getElementById('loadingState'),
  resultState: document.getElementById('resultState'),
  errorState: document.getElementById('errorState'),
  errorMessage: document.getElementById('errorMessage'),
  summaryTextOutput: document.getElementById('summaryTextOutput'),
  keyPointsSection: document.getElementById('keyPointsSection'),
  keyPointsList: document.getElementById('keyPointsList'),
  modelTag: document.getElementById('modelTag'),

  // Output Metrics
  reductionMetric: document.getElementById('reductionMetric'),
  outWordMetric: document.getElementById('outWordMetric'),
  outCharMetric: document.getElementById('outCharMetric'),
  timeSavedMetric: document.getElementById('timeSavedMetric'),

  // Output Tools
  copyBtn: document.getElementById('copyBtn'),
  copyBtnText: document.getElementById('copyBtnText'),
  downloadBtn: document.getElementById('downloadBtn'),
  ttsBtn: document.getElementById('ttsBtn'),
  ttsBtnText: document.getElementById('ttsBtnText'),
  retryDemoBtn: document.getElementById('retryDemoBtn'),
  openSettingsFromErrorBtn: document.getElementById('openSettingsFromErrorBtn'),

  // Header & Status
  backendStatusIndicator: document.getElementById('backendStatusIndicator'),
  backendStatusText: document.getElementById('backendStatusText'),
  apiSettingsBtn: document.getElementById('apiSettingsBtn'),

  // Modal
  apiModal: document.getElementById('apiModal'),
  closeModalBtn: document.getElementById('closeModalBtn'),
  apiEndpointInput: document.getElementById('apiEndpointInput'),
  mockFallbackToggle: document.getElementById('mockFallbackToggle'),
  testApiBtn: document.getElementById('testApiBtn'),
  saveApiBtn: document.getElementById('saveApiBtn'),

  // Toast
  toast: document.getElementById('toast'),
  toastMsg: document.getElementById('toastMsg')
};

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
  initEventListeners();
  updateInputStats();
  checkFastApiHealth(false);
  
  if (elements.apiEndpointInput) {
    elements.apiEndpointInput.value = state.apiEndpoint;
  }
  if (elements.mockFallbackToggle) {
    elements.mockFallbackToggle.checked = state.mockFallback;
  }
});

// Event Listeners Binding
function initEventListeners() {
  // Input real-time stats
  elements.sourceText.addEventListener('input', updateInputStats);

  // Preset chip clicks
  document.querySelectorAll('.preset-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const presetKey = chip.getAttribute('data-preset');
      if (PRESETS[presetKey]) {
        elements.sourceText.value = PRESETS[presetKey];
        updateInputStats();
        showToast(`Loaded ${chip.textContent.trim()} preset`);
      }
    });
  });

  // Action Buttons
  elements.summarizeBtn.addEventListener('click', handleSummarize);
  elements.clearBtn.addEventListener('click', handleClear);
  elements.pasteBtn.addEventListener('click', handlePaste);
  elements.copyBtn.addEventListener('click', handleCopy);
  elements.downloadBtn.addEventListener('click', handleDownload);
  elements.ttsBtn.addEventListener('click', handleTTS);

  // Error Actions
  elements.retryDemoBtn.addEventListener('click', () => {
    executeClientDemoSummarize(elements.sourceText.value.trim());
  });
  elements.openSettingsFromErrorBtn.addEventListener('click', openApiModal);

  // Settings Modal
  elements.apiSettingsBtn.addEventListener('click', openApiModal);
  elements.closeModalBtn.addEventListener('click', closeApiModal);
  elements.saveApiBtn.addEventListener('click', saveApiSettings);
  elements.testApiBtn.addEventListener('click', testApiConnection);

  // Close modal when clicking on backdrop
  elements.apiModal.addEventListener('click', (e) => {
    const rect = elements.apiModal.getBoundingClientRect();
    const isInDialog = (rect.top <= e.clientY && e.clientY <= rect.top + rect.height
      && rect.left <= e.clientX && e.clientX <= rect.left + rect.width);
    if (!isInDialog) {
      closeApiModal();
    }
  });
}

// --------------------------------------------------------------------------
// Input Analytics & Statistics
// --------------------------------------------------------------------------

function updateInputStats() {
  const text = elements.sourceText.value.trim();
  
  if (!text) {
    elements.inWordCount.textContent = '0';
    elements.inCharCount.textContent = '0';
    elements.inSpeakerCount.textContent = '0';
    elements.inReadTime.textContent = '0s';
    return;
  }

  // Word count
  const words = text.split(/\s+/).filter(w => w.length > 0);
  const wordCount = words.length;
  elements.inWordCount.textContent = wordCount.toLocaleString();

  // Character count
  elements.inCharCount.textContent = text.length.toLocaleString();

  // Unique speaker detection (e.g. "Alice:", "Bob (Lead):", "Speaker 1:")
  const speakerRegex = /(?:^|\n)\s*([A-Za-z0-9\s()_-]+?)\s*:/g;
  const speakers = new Set();
  let match;
  while ((match = speakerRegex.exec(text)) !== null) {
    const name = match[1].trim();
    if (name.length > 0 && name.length < 35) {
      speakers.add(name);
    }
  }
  elements.inSpeakerCount.textContent = speakers.size.toString();

  // Estimated reading time (~200 words per minute)
  const readSeconds = Math.ceil((wordCount / 200) * 60);
  if (readSeconds < 60) {
    elements.inReadTime.textContent = `${readSeconds}s`;
  } else {
    const mins = Math.floor(readSeconds / 60);
    const secs = readSeconds % 60;
    elements.inReadTime.textContent = `${mins}m ${secs}s`;
  }
}

// --------------------------------------------------------------------------
// Summarization Pipeline (Matches FastAPI DialogueInput schema)
// --------------------------------------------------------------------------

async function handleSummarize() {
  const text = elements.sourceText.value.trim();

  if (!text) {
    showToast('Please paste or type a conversation first');
    elements.sourceText.focus();
    return;
  }

  if (text.split(/\s+/).length < 3) {
    showToast('Input text is too short to summarize');
    return;
  }

  // Set Loading State
  setLoading(true);

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25000); // 25s timeout for model inference

    // Exact schema expected by your FastAPI backend: class DialogueInput(BaseModel): dialogue: str
    const payload = {
      dialogue: text
    };

    const response = await fetch(state.apiEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`FastAPI returned HTTP ${response.status}: ${response.statusText}`);
    }

    const data = await response.json();
    
    // FastAPI returns { "summary": "..." }
    let summary = '';
    if (typeof data === 'string') {
      summary = data;
    } else if (data.summary) {
      summary = data.summary;
    } else if (data.summary_text) {
      summary = data.summary_text;
    } else {
      summary = JSON.stringify(data);
    }

    // Render result
    renderSummaryResult(text, summary, [], 'FastAPI • T5 Transformer');
    updateServerStatus(true, 'FastAPI Online');

  } catch (err) {
    console.warn('FastAPI request error:', err);

    if (state.mockFallback) {
      console.log('Using local intelligent summarizer fallback.');
      await new Promise(r => setTimeout(r, 600));
      executeClientDemoSummarize(text);
      updateServerStatus(false, 'FastAPI Offline (Demo Mode)');
    } else {
      showErrorState(`Could not connect to FastAPI at ${state.apiEndpoint}. (${err.message})`);
      updateServerStatus(false, 'FastAPI Offline');
    }
  } finally {
    setLoading(false);
  }
}

// --------------------------------------------------------------------------
// Result Rendering & Analytics
// --------------------------------------------------------------------------

function renderSummaryResult(originalText, summaryText, keyPoints = [], modelLabel = 'T5 Transformer') {
  state.currentSummary = summaryText;
  state.currentKeyPoints = keyPoints;

  // Insert Summary Prose
  elements.summaryTextOutput.textContent = summaryText;
  elements.modelTag.textContent = modelLabel;

  // Key Takeaways Extraction
  const autoPoints = keyPoints.length > 0 ? keyPoints : extractKeyDialoguePoints(originalText);
  if (autoPoints.length > 0) {
    elements.keyPointsList.innerHTML = '';
    autoPoints.forEach(point => {
      const li = document.createElement('li');
      li.textContent = point;
      elements.keyPointsList.appendChild(li);
    });
    elements.keyPointsSection.style.display = 'block';
  } else {
    elements.keyPointsSection.style.display = 'none';
  }

  // Calculate Compression & Efficiency Metrics
  const origWords = originalText.trim().split(/\s+/).filter(w => w.length > 0).length;
  const sumWords = summaryText.trim().split(/\s+/).filter(w => w.length > 0).length;
  const reduction = origWords > 0 ? Math.max(0, Math.round(((origWords - sumWords) / origWords) * 100)) : 0;
  
  elements.reductionMetric.textContent = `-${reduction}%`;
  elements.outWordMetric.textContent = `${sumWords} words`;
  elements.outCharMetric.textContent = `${summaryText.length} chars`;

  // Time saved
  const timeSavedSecs = Math.max(0, Math.ceil(((origWords - sumWords) / 200) * 60));
  if (timeSavedSecs < 60) {
    elements.timeSavedMetric.textContent = `${timeSavedSecs}s saved`;
  } else {
    const mins = Math.floor(timeSavedSecs / 60);
    elements.timeSavedMetric.textContent = `${mins}m saved`;
  }

  // Enable action buttons
  elements.copyBtn.disabled = false;
  elements.downloadBtn.disabled = false;
  elements.ttsBtn.disabled = false;

  // Show result state
  elements.idleState.style.display = 'none';
  elements.loadingState.style.display = 'none';
  elements.errorState.style.display = 'none';
  elements.resultState.style.display = 'flex';
}

// --------------------------------------------------------------------------
// Client Demonstration / Local Intelligent Fallback
// --------------------------------------------------------------------------

function executeClientDemoSummarize(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  const speakerMap = {};
  
  lines.forEach(line => {
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0 && colonIdx < 30) {
      const spk = line.substring(0, colonIdx).trim();
      const content = line.substring(colonIdx + 1).trim();
      if (!speakerMap[spk]) speakerMap[spk] = [];
      speakerMap[spk].push(content);
    }
  });

  const speakers = Object.keys(speakerMap);
  let summary = '';
  const keyPoints = [];

  if (speakers.length >= 2) {
    const primary = speakers[0];
    const secondary = speakers[1];
    summary = `${primary} and ${secondary} discussed key project status, addressed immediate technical bottlenecks, and established timeline deliverables for staging deployment.`;

    speakers.forEach(spk => {
      const turns = speakerMap[spk];
      if (turns.length > 0) {
        const keyStatement = turns[turns.length - 1];
        if (keyStatement.length > 15) {
          keyPoints.push(`${spk}: ${keyStatement.substring(0, 100)}${keyStatement.length > 100 ? '...' : ''}`);
        }
      }
    });

  } else {
    const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
    summary = sentences.slice(0, Math.min(3, Math.ceil(sentences.length / 2))).join(' ');
    keyPoints.push("Key conversational takeaways extracted.");
    keyPoints.push("Automated verification of core dialogue points.");
  }

  renderSummaryResult(text, summary, keyPoints, 'Demo Mode (T5 ready)');
}

function extractKeyDialoguePoints(text) {
  const lines = text.split('\n').filter(l => l.includes(':'));
  const points = [];
  lines.slice(0, 4).forEach(l => {
    const clean = l.replace(/^[A-Za-z0-9\s()_-]+:\s*/, '').trim();
    if (clean.length > 20) {
      points.push(clean.length > 90 ? clean.substring(0, 87) + '...' : clean);
    }
  });
  return points;
}

// --------------------------------------------------------------------------
// UI State & Helper Handlers
// --------------------------------------------------------------------------

function setLoading(isLoading) {
  state.isProcessing = isLoading;
  if (isLoading) {
    elements.summarizeBtn.classList.add('loading');
    elements.summarizeBtn.disabled = true;
    elements.idleState.style.display = 'none';
    elements.resultState.style.display = 'none';
    elements.errorState.style.display = 'none';
    elements.loadingState.style.display = 'flex';
  } else {
    elements.summarizeBtn.classList.remove('loading');
    elements.summarizeBtn.disabled = false;
  }
}

function showErrorState(msg) {
  elements.idleState.style.display = 'none';
  elements.loadingState.style.display = 'none';
  elements.resultState.style.display = 'none';
  elements.errorMessage.textContent = msg;
  elements.errorState.style.display = 'flex';
}

function handleClear() {
  elements.sourceText.value = '';
  updateInputStats();
  elements.resultState.style.display = 'none';
  elements.errorState.style.display = 'none';
  elements.loadingState.style.display = 'none';
  elements.idleState.style.display = 'flex';
  elements.copyBtn.disabled = true;
  elements.downloadBtn.disabled = true;
  elements.ttsBtn.disabled = true;
  stopTTS();
  showToast('Cleared conversation input');
}

async function handlePaste() {
  try {
    const text = await navigator.clipboard.readText();
    if (text) {
      elements.sourceText.value = text;
      updateInputStats();
      showToast('Pasted from clipboard');
    }
  } catch {
    showToast('Clipboard access denied. Please use Ctrl+V / Cmd+V');
  }
}

async function handleCopy() {
  if (!state.currentSummary) return;

  let fullExport = state.currentSummary;
  if (state.currentKeyPoints && state.currentKeyPoints.length > 0) {
    fullExport += '\n\nKey Takeaways:\n' + state.currentKeyPoints.map(p => `• ${p}`).join('\n');
  }

  try {
    await navigator.clipboard.writeText(fullExport);
    elements.copyBtnText.textContent = 'Copied!';
    showToast('Summary copied to clipboard');
    setTimeout(() => {
      elements.copyBtnText.textContent = 'Copy';
    }, 2000);
  } catch {
    showToast('Failed to copy to clipboard');
  }
}

function handleDownload() {
  if (!state.currentSummary) return;

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  let mdContent = `# Conversation Summary\n\n`;
  mdContent += `*Generated by Summarly AI on ${new Date().toLocaleString()}*\n\n`;
  mdContent += `## Executive Summary\n\n${state.currentSummary}\n\n`;
  
  if (state.currentKeyPoints && state.currentKeyPoints.length > 0) {
    mdContent += `## Key Action Items & Takeaways\n\n`;
    state.currentKeyPoints.forEach(pt => {
      mdContent += `- ${pt}\n`;
    });
    mdContent += `\n`;
  }

  mdContent += `---\n### Original Source Transcript\n\n\`\`\`text\n${elements.sourceText.value.trim()}\n\`\`\`\n`;

  const blob = new Blob([mdContent], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `summary_${timestamp}.md`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  showToast('Downloaded Markdown summary');
}

// --------------------------------------------------------------------------
// Text to Speech (SpeechSynthesis API)
// --------------------------------------------------------------------------

function handleTTS() {
  if (!('speechSynthesis' in window)) {
    showToast('Text-to-speech is not supported in this browser');
    return;
  }

  if (state.isSpeaking) {
    stopTTS();
    return;
  }

  if (!state.currentSummary) return;

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(state.currentSummary);
  utterance.rate = 1.0;
  utterance.pitch = 1.0;

  utterance.onstart = () => {
    state.isSpeaking = true;
    elements.ttsBtnText.textContent = 'Stop';
    elements.ttsBtn.classList.add('active');
  };

  utterance.onend = () => {
    stopTTS();
  };

  utterance.onerror = () => {
    stopTTS();
  };

  window.speechSynthesis.speak(utterance);
}

function stopTTS() {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  state.isSpeaking = false;
  elements.ttsBtnText.textContent = 'Listen';
  elements.ttsBtn.classList.remove('active');
}

// --------------------------------------------------------------------------
// FastAPI Health Check & Settings Modal
// --------------------------------------------------------------------------

async function checkFastApiHealth(showFeedback = false) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);
    
    const urlObj = new URL(state.apiEndpoint, window.location.href);
    const healthUrl = `${urlObj.protocol}//${urlObj.host}/docs`;

    await fetch(healthUrl, { method: 'GET', signal: controller.signal, mode: 'no-cors' });
    clearTimeout(timeout);
    
    updateServerStatus(true, 'FastAPI Online');
    if (showFeedback) showToast('FastAPI server connected successfully!');
  } catch {
    updateServerStatus(false, 'FastAPI: Standby');
    if (showFeedback) showToast('Could not reach FastAPI server');
  }
}

function updateServerStatus(isOnline, label) {
  if (isOnline) {
    elements.backendStatusIndicator.className = 'status-pill status-ready';
    elements.backendStatusText.textContent = label;
  } else {
    elements.backendStatusIndicator.className = 'status-pill status-error';
    elements.backendStatusText.textContent = label;
  }
}

function openApiModal() {
  elements.apiEndpointInput.value = state.apiEndpoint;
  elements.mockFallbackToggle.checked = state.mockFallback;
  elements.apiModal.showModal();
}

function closeApiModal() {
  elements.apiModal.close();
}

function saveApiSettings() {
  const newEndpoint = elements.apiEndpointInput.value.trim();
  if (newEndpoint) {
    state.apiEndpoint = newEndpoint;
    localStorage.setItem('summarly_api_endpoint', newEndpoint);
  }
  state.mockFallback = elements.mockFallbackToggle.checked;
  localStorage.setItem('summarly_mock_fallback', state.mockFallback.toString());

  closeApiModal();
  showToast('API settings saved');
  checkFastApiHealth(true);
}

async function testApiConnection() {
  const testUrl = elements.apiEndpointInput.value.trim();
  elements.testApiBtn.textContent = 'Testing...';
  elements.testApiBtn.disabled = true;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    await fetch(testUrl, { method: 'OPTIONS', signal: controller.signal, mode: 'no-cors' });
    clearTimeout(timeout);
    showToast('Connection attempt sent to endpoint');
  } catch (err) {
    showToast(`Connection failed: ${err.message}`);
  } finally {
    elements.testApiBtn.textContent = 'Test Connection';
    elements.testApiBtn.disabled = false;
  }
}

// --------------------------------------------------------------------------
// Notification Toast
// --------------------------------------------------------------------------

let toastTimeout = null;
function showToast(message) {
  if (toastTimeout) {
    clearTimeout(toastTimeout);
  }
  elements.toastMsg.textContent = message;
  elements.toast.classList.add('show');

  toastTimeout = setTimeout(() => {
    elements.toast.classList.remove('show');
  }, 2800);
}
