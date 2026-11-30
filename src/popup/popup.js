import '@fontsource-variable/inter/opsz.css';
import { MSG } from '../engine/contract.js';
import { ENABLE_LIVE_VOICE, VOICE_GATED_MESSAGE } from '../engine/firebaseConfig.js';
import { getSettings, setSettings, getRecentStats } from '../shared/storage.js';

const $ = (s) => document.querySelector(s);
const SRC_LABEL = { 'on-device': 'Gemini Nano', cloud: 'Hybrid AI · Cloud', mock: 'Heuristic — not AI', none: 'Hybrid AI' };
let loggedDebugToken = false;

async function renderToday() {
  const [today = { total: 0, rage: 0, fear: 0, envy: 0, clean: 0 }] = (await getRecentStats(1));
  const bait = today.rage + today.fear + today.envy;
  const pct = today.total ? Math.round((bait / today.total) * 100) : 0;
  countUp($('#pct'), pct);
  $('#sub').textContent = today.total
    ? `${today.total.toLocaleString()} headline${today.total === 1 ? '' : 's'} read`
    : 'No headlines yet';
  for (const k of ['rage', 'fear', 'envy', 'clean']) {
    $(`#bar [data-k='${k}']`).style.width = today.total ? `${(today[k] / today.total) * 100}%` : '0';
    $(`#legend [data-k='${k}'] b`).textContent = today[k];
  }
}

async function renderEngine() {
  const chip = $('#engine');
  try {
    const res = await chrome.runtime.sendMessage({ type: MSG.STATUS });
    const s = res?.status || { source: 'none', ready: false };
    const effectiveSrc = s.source === 'none' && s.device === 'available' ? 'on-device' : s.source;
    chip.dataset.src = effectiveSrc;
    chip.querySelector('span').textContent = effectiveSrc === 'none'
      ? (s.localOnly ? 'Local only' : s.online === false ? 'Offline' : 'Hybrid AI')
      : (SRC_LABEL[effectiveSrc] || effectiveSrc);
    chip.title = s.needsAppCheck ? 'Hybrid AI: using on-device Gemini Nano when available' : (s.message || '');
    // Offer the download click whenever Nano can still be downloaded, not only when the cloud is
    // missing: Chrome only downloads Gemini Nano after a user gesture, so this click is the way in.
    const needsDownload = s.device === 'downloadable' || s.device === 'downloading';
    $('#turnOn').hidden = (s.ready || effectiveSrc === 'on-device') && !needsDownload;
    // Keep the debug token in DevTools console for local testing instead of flashing a developer banner in the popup.
    if (res?.debugToken && !loggedDebugToken) {
      loggedDebugToken = true;
      console.info('[Debait] App Check debug token (register in Firebase Console for local cloud testing):', res.debugToken);
    }
  } catch {
    chip.dataset.src = 'none';
    chip.querySelector('span').textContent = 'Hybrid AI';
  }
}

async function renderSwitches() {
  const settings = await getSettings();
  for (const input of document.querySelectorAll('[data-setting]')) {
    if (!input) continue;
    const key = input.dataset?.setting;
    if (!key) continue;
    const row = input.closest('.row');
    if (key === 'voice' && !ENABLE_LIVE_VOICE) {
      input.checked = false;
      if (row) row.remove();
      console.debug('[Debait]', VOICE_GATED_MESSAGE);
      continue;
    }
    if (key === 'voice' && row) row.hidden = false;
    input.checked = !!settings[key];
    input.addEventListener('change', () => setSettings({ [key]: !!input?.checked }).then(renderEngine));
  }
}

$('#debaitPage').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'debait/togglePage' });
    window.close();
  } catch {
    const url = tab?.url || '';
    $('#debaitPage').textContent = /^(chrome|edge|about|chrome-extension):|chromewebstore|chrome\.google\.com\/webstore/.test(url)
      ? 'Chrome does not allow extensions on this page'
      : 'Refresh this page to start Debait here';
  }
});

// Must run from a click: Chrome only downloads Gemini Nano after a user gesture.
$('#turnOn').addEventListener('click', async () => {
  const btn = $('#turnOn');
  btn.disabled = true;
  try {
    if (typeof LanguageModel === 'undefined') throw new Error('This Chrome cannot run Gemini Nano (needs Chrome 138+ on a supported computer)');
    const opts = { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };
    const avail = await LanguageModel.availability(opts);
    if (avail === 'unavailable') throw new Error('This computer cannot run Gemini Nano');
    btn.textContent = 'Downloading Gemini Nano…';
    const session = await LanguageModel.create({
      ...opts,
      monitor(m) {
        m.addEventListener('downloadprogress', (e) => { btn.textContent = `Downloading Gemini Nano… ${Math.round(e.loaded * 100)}%`; });
      },
    });
    session.destroy();
    await chrome.runtime.sendMessage({ type: MSG.INIT }).catch(() => {});
    btn.textContent = 'Gemini Nano is ready';
  } catch (err) {
    btn.textContent = err.message.length > 60 ? 'Could not download Gemini Nano' : err.message;
    btn.title = err.message;
  }
  btn.disabled = false;
  renderEngine();
});

$('#openFacts').addEventListener('click', async () => {
  try {
    const win = await chrome.windows.getCurrent();
    await chrome.sidePanel.open({ windowId: win.id });
    window.close();
  } catch {
    // the side panel can be blocked on some pages: open Mind Facts in a tab instead
    chrome.tabs.create({ url: chrome.runtime.getURL('src/sidepanel/index.html') });
    window.close();
  }
});

function countUp(el, to) {
  const start = performance.now();
  const tick = (t) => {
    const p = Math.min(1, (t - start) / 800);
    el.textContent = String(Math.round(to * (1 - Math.pow(1 - p, 3))));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

$('#copyToken')?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#token')?.textContent || '');
    $('#copyToken').textContent = 'Copied';
  } catch { /* clipboard unavailable */ }
});

// Run on this site
(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let host = '';
  try { if (tab?.url && /^https?:/.test(tab.url)) host = new URL(tab.url).hostname.replace(/^www./, ''); } catch { /* chrome:// pages */ }
  if (!host) { $('.site').hidden = true; return; }
  $('#host').textContent = host;
  const s = await getSettings();
  const siteOn = $('#siteOn');
  if (siteOn) {
    siteOn.checked = !s.disabledSites.includes(host);
    siteOn.addEventListener('change', async () => {
      const cur = await getSettings();
      const off = new Set(cur.disabledSites);
      if (siteOn?.checked) off.delete(host); else off.add(host);
      await setSettings({ disabledSites: [...off] });
    });
  }
})();

(async () => {
  const { debaitErrors = [] } = await chrome.storage.local.get('debaitErrors');
  const recent = debaitErrors.filter((e) => (
    Date.now() - Date.parse(e.at) < 30 * 60 * 1000
    && !/app ?check|401|403|debug token/i.test(String(e.message || ''))
  ));
  if (!recent.length) return;
  $('#problems').hidden = false;
  $('#problemList').textContent = recent.slice(0, 3).map((e) => `${e.where}: ${e.message.split('\n')[0]}`).join(' · ');
  $('#copyProblems').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(recent.map((e) => `[${e.at}] ${e.where}\n${e.message}`).join('\n\n'));
      $('#copyProblems').textContent = 'Copied';
    } catch { /* clipboard unavailable */ }
  });
})();

renderToday();
renderEngine();
renderSwitches();
