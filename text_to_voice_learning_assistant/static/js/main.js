/* main.js - dictionary + summarization + editor actions */
(() => {
  'use strict';

  const UI = window.TextVoiceUI;
  const Voice = window.TextVoiceVoice;

  const qs = (s, el = document) => UI?.qs ? UI.qs(s, el) : el.querySelector(s);

  function getEditor() { return qs('#editor'); }

  function getSelectedWordFromEditor() {
    // If a popup-selected word exists (from selection), prefer it
    const ed = getEditor();
    if (!ed) return '';

    const forced = ed.dataset?.selectedWord;
    if (forced) return forced;

    const value = ed.value || '';
    const start = ed.selectionStart ?? 0;
    const end = ed.selectionEnd ?? 0;

    const selected = value.substring(start, end).trim();
    if (selected) {
      // single token prefered
      return selected.split(/\s+/)[0].replace(/[^A-Za-z']/g, '');
    }

    // If nothing selected: try word under cursor
    const left = value.slice(0, start);
    const right = value.slice(start);
    const lMatch = left.match(/[A-Za-z']+$/);
    const rMatch = right.match(/^[A-Za-z']+/);
    const word = `${lMatch ? lMatch[0] : ''}${rMatch ? rMatch[0] : ''}`;
    return (word || '').trim();
  }

  function replaceSelectionInEditor(newWord) {
    const ed = getEditor();
    if (!ed) return;
    const value = ed.value || '';
    const start = ed.selectionStart ?? 0;
    const end = ed.selectionEnd ?? 0;

    const before = value.slice(0, start);
    const after = value.slice(end);
    ed.value = before + newWord + after;

    const cursor = (before + newWord).length;
    ed.focus();
    ed.setSelectionRange(cursor, cursor);
  }

  async function fetchDictionary(word) {
    const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`;
    const res = await fetch(url);
    if (!res.ok) {
      const err = await res.text().catch(() => '');
      throw new Error(err || 'Dictionary lookup failed');
    }
    return res.json();
  }

  function renderVocab({ word, definitions, synonyms }) {
    const root = qs('#vocabResult');
    if (!root) return;

    const defsHtml = definitions.length
      ? `<ul class="bullets">${definitions.slice(0, 4).map(d => `<li>${escapeHtml(d)}</li>`).join('')}</ul>`
      : `<div class="muted">No definitions found.</div>`;

    const syns = Array.from(new Set(synonyms)).filter(Boolean).slice(0, 18);

    root.innerHTML = `
      <div class="vocab__card">
        <div class="vocab__title">
          <div>
            <div class="vocab__word">${escapeHtml(word)}</div>
            <div class="muted tiny">Click a synonym to replace the selected word.</div>
          </div>
        </div>
        <h3 style="margin:12px 0 8px">Meaning</h3>
        ${defsHtml}
        <h3 style="margin:12px 0 8px">Synonyms</h3>
        <div class="tags">
          ${syns.length ? syns.map(s => `<button class="tag" type="button" data-syn="${escapeAttr(s)}">${escapeHtml(s)}</button>`).join('') : `<span class="muted">No synonyms available.</span>`}
        </div>
      </div>
    `;

    root.querySelectorAll('[data-syn]').forEach(btn => {
      btn.addEventListener('click', () => {
        const s = btn.getAttribute('data-syn');
        if (!s) return;
        replaceSelectionInEditor(s);
        UI?.toast?.({ kind: 'success', title: 'Replaced', message: `Replaced with “${s}”.` });
      });
    });
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function escapeAttr(str){
    return escapeHtml(str).replace(/`/g, '&#96;');
  }

  async function handleLookup() {
    const word = getSelectedWordFromEditor();
    if (!word) {
      UI?.toast?.({ kind: 'error', title: 'Select a word', message: 'Select a word (or place cursor on a word) in the editor first.' });
      return;
    }

    const root = qs('#vocabResult');
    if (root) root.innerHTML = `<div class="vocab__card"><div class="muted">Loading “${escapeHtml(word)}”…</div></div>`;

    try {
      const data = await fetchDictionary(word);
      const entry = data?.[0];

      const defs = [];
      const syns = [];
      for (const m of (entry?.meanings || [])) {
        for (const d of (m?.definitions || [])) {
          if (d?.definition) defs.push(d.definition);
          if (Array.isArray(d?.synonyms)) syns.push(...d.synonyms);
        }
        if (Array.isArray(m?.synonyms)) syns.push(...m.synonyms);
      }

      renderVocab({ word, definitions: defs, synonyms: syns });
      UI?.toast?.({ kind: 'success', title: 'Vocabulary', message: `Loaded results for “${word}”.` });
    } catch (e) {
      if (root) root.innerHTML = `<div class="vocab__card"><div class="muted">No results found for “${escapeHtml(word)}”.</div></div>`;
      UI?.toast?.({ kind: 'error', title: 'Dictionary', message: 'Could not fetch meaning/synonyms.' });
    }
  }

  async function summarize() {
    const ed = getEditor();
    const state = qs('#summaryState');
    const length = qs('#summaryLength')?.value || 'medium';

    const text = (ed?.value || '').trim();
    if (!text) {
      UI?.toast?.({ kind: 'error', title: 'No text', message: 'Please add text in the editor to summarize.' });
      return;
    }

    if (state) state.textContent = 'Summarizing…';

    try {
      const res = await fetch('/api/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, length })
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Summarization failed');
      }

      const card = qs('#summaryCard');
      const out = qs('#summaryText');
      if (out) out.textContent = json.summary || '';
      if (card) card.hidden = false;
      if (state) state.textContent = '';

      UI?.toast?.({ kind: 'success', title: 'Summary ready', message: `Generated a ${length} summary.` });
    } catch {
      if (state) state.textContent = 'Could not summarize. Try shorter text.';
      UI?.toast?.({ kind: 'error', title: 'Summarize', message: 'Backend summarization failed.' });
    }
  }

  function wireSummaryActions() {
    document.querySelectorAll('[data-summary-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-summary-action');
        const text = qs('#summaryText')?.textContent || '';

        if (!text.trim()) return;

        if (action === 'speak') Voice?.speakText?.(text);
        if (action === 'copy') copyToClipboard(text);
        if (action === 'download') {
          const date = new Date().toISOString().slice(0, 10);
          downloadTxt(`textvoice-summary-${date}.txt`, text);
          UI?.toast?.({ kind: 'success', title: 'Downloaded', message: 'Summary saved as .txt.' });
        }
        if (action === 'save') {
          addHistoryItem({ kind: 'summary', title: 'Summary', text });
        }
        if (action === 'replace') {
          const ed = getEditor();
          if (ed) ed.value = text;
          saveEditorToLocal();
          updateStats();
          UI?.toast?.({ kind: 'success', title: 'Editor updated', message: 'Replaced editor text with summary.' });
        }
      });
    });
  }

  async function copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      UI?.toast?.({ kind: 'success', title: 'Copied', message: 'Copied to clipboard.' });
    } catch {
      UI?.toast?.({ kind: 'error', title: 'Copy failed', message: 'Clipboard permission denied.' });
    }
  }

  // ----------------------------
  // Stats + Autosave
  // ----------------------------
  const LS_KEY = 'textvoice.editor.v1';
  const LS_HISTORY = 'textvoice.history.v1';

  function countWords(text) {
    const t = (text || '').trim();
    if (!t) return 0;
    return t.split(/\s+/).filter(Boolean).length;
  }

  function updateStats() {
    const ed = getEditor();
    const text = ed?.value || '';

    const words = countWords(text);
    const chars = text.length;

    // ~200 wpm reading speed
    const minutes = Math.max(0, Math.round((words / 200) * 10) / 10);

    const wEl = qs('#statWords');
    const cEl = qs('#statChars');
    const tEl = qs('#statTime');

    if (wEl) wEl.textContent = String(words);
    if (cEl) cEl.textContent = String(chars);
    if (tEl) tEl.textContent = `${minutes || 0} min`;
  }

  function setAutosaveState(msg) {
    const el = qs('#statSave');
    if (el) el.textContent = msg;
  }

  function saveEditorToLocal() {
    const ed = getEditor();
    if (!ed) return;

    try {
      localStorage.setItem(LS_KEY, ed.value || '');
      const now = new Date();
      setAutosaveState(`Saved ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    } catch {
      setAutosaveState('Blocked');
    }
  }

  function restoreEditorFromLocal() {
    const ed = getEditor();
    if (!ed) return;

    try {
      const saved = localStorage.getItem(LS_KEY);
      if (saved && !ed.value) {
        ed.value = saved;
        setAutosaveState('Restored');
      } else {
        setAutosaveState('On');
      }
    } catch {
      setAutosaveState('Off');
    }
  }

  function downloadTxt(filename, content) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function wireEditorActions() {
    document.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-action');
        const ed = getEditor();

        if (!ed) return;

        if (action === 'clear') {
          const ok = confirm('Clear the editor? This will remove the current text.');
          if (!ok) return;
          ed.value = '';
          updateStats();
          saveEditorToLocal();
          UI?.toast?.({ kind: 'success', title: 'Cleared', message: 'Editor cleared.' });
        }

        if (action === 'copy') copyToClipboard(ed.value || '');

        if (action === 'speak') Voice?.speakText?.(ed.value || '');

        if (action === 'download') {
          const date = new Date().toISOString().slice(0, 10);
          downloadTxt(`textvoice-${date}.txt`, ed.value || '');
          UI?.toast?.({ kind: 'success', title: 'Downloaded', message: 'Saved as .txt file.' });
        }
      });
    });
  }

  function wireEditorLiveUpdates() {
    const ed = getEditor();
    if (!ed) return;

    let saveTimer = null;

    const scheduleSave = () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveEditorToLocal, 500);
    };

    ed.addEventListener('input', () => {
      updateStats();
      scheduleSave();
    });

    // initial
    updateStats();
  }

  // ----------------------------
  // History (localStorage)
  // ----------------------------
  function loadHistory() {
    try {
      const raw = localStorage.getItem(LS_HISTORY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function saveHistory(items) {
    try { localStorage.setItem(LS_HISTORY, JSON.stringify(items)); } catch {}
  }

  function addHistoryItem({ kind, title, text }) {
    const t = (text || '').trim();
    if (!t) {
      UI?.toast?.({ kind: 'error', title: 'Nothing to save', message: 'Add some text first.' });
      return;
    }

    const items = loadHistory();
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    items.unshift({ id, kind, title, text: t, createdAt: new Date().toISOString() });
    saveHistory(items.slice(0, 50));
    renderHistory();
    UI?.toast?.({ kind: 'success', title: 'Saved', message: `${kind} saved to history.` });
  }

  function deleteHistoryItem(id) {
    const items = loadHistory().filter(x => x.id !== id);
    saveHistory(items);
    renderHistory();
  }

  function clearHistory() {
    const ok = confirm('Clear all history items?');
    if (!ok) return;
    saveHistory([]);
    renderHistory();
    UI?.toast?.({ kind: 'success', title: 'History', message: 'History cleared.' });
  }

  function renderHistory() {
    const root = qs('#historyList');
    if (!root) return;

    const items = loadHistory();
    const byId = new Map(items.map(it => [it.id, it]));

    if (!items.length) {
      root.innerHTML = `<div class="hitem"><div class="muted">No saved items yet.</div></div>`;
      return;
    }

    root.innerHTML = items.map((it) => {
      const created = it.createdAt ? new Date(it.createdAt) : new Date();
      const meta = `${it.kind.toUpperCase()} • ${created.toLocaleString()}`;
      const preview = escapeHtml(it.text.slice(0, 600));

      return `
        <div class="hitem" data-hid="${escapeAttr(it.id)}">
          <div class="hitem__top">
            <div>
              <div class="hitem__title">${escapeHtml(it.title || it.kind)}</div>
              <div class="hitem__meta">${escapeHtml(meta)}</div>
            </div>
            <button class="btn btn--ghost btn--sm" type="button" data-hdel>Delete</button>
          </div>
          <div class="hitem__text">${preview}</div>
          <div class="hitem__actions">
            <button class="btn btn--secondary btn--sm" type="button" data-hrestore>Restore to editor</button>
            <button class="btn btn--secondary btn--sm" type="button" data-hcopy>Copy</button>
            <button class="btn btn--secondary btn--sm" type="button" data-hdownload>Download</button>
          </div>
        </div>
      `;
    }).join('');

    root.querySelectorAll('.hitem').forEach(card => {
      const id = card.getAttribute('data-hid');
      const item = id ? byId.get(id) : null;
      if (!id || !item) return;

      card.querySelector('[data-hdel]')?.addEventListener('click', () => deleteHistoryItem(id));
      card.querySelector('[data-hrestore]')?.addEventListener('click', () => {
        const ed = getEditor();
        if (ed) ed.value = item.text;
        saveEditorToLocal();
        updateStats();
        UI?.toast?.({ kind: 'success', title: 'Restored', message: 'Restored text to editor.' });
      });
      card.querySelector('[data-hcopy]')?.addEventListener('click', () => copyToClipboard(item.text));
      card.querySelector('[data-hdownload]')?.addEventListener('click', () => {
        const date = (item.createdAt || new Date().toISOString()).slice(0, 10);
        downloadTxt(`textvoice-${item.kind}-${date}.txt`, item.text);
      });
    });
  }

  function wireHistory() {
    qs('#btnSaveNote')?.addEventListener('click', () => {
      const text = getEditor()?.value || '';
      addHistoryItem({ kind: 'note', title: 'Note', text });
    });

    qs('#btnSaveSummary')?.addEventListener('click', () => {
      const text = qs('#summaryText')?.textContent || '';
      addHistoryItem({ kind: 'summary', title: 'Summary', text });
    });

    qs('#btnClearHistory')?.addEventListener('click', clearHistory);

    qs('#btnQuickSave')?.addEventListener('click', () => {
      const text = getEditor()?.value || '';
      addHistoryItem({ kind: 'note', title: 'Quick Save', text });
    });

    qs('#btnQuickHistory')?.addEventListener('click', () => {
      // Activate history panel using sidebar buttons
      const btn = document.querySelector('.navitem[data-panel="history"]');
      btn?.click();
    });

    renderHistory();
  }

  function wireShortcuts() {
    const ed = getEditor();
    if (!ed) return;

    document.addEventListener('keydown', (e) => {
      const isMac = navigator.platform.toLowerCase().includes('mac');
      const mod = isMac ? e.metaKey : e.ctrlKey;
      if (!mod) return;

      const key = (e.key || '').toLowerCase();

      // Ctrl/Cmd+Enter => summarize
      if (key === 'enter') {
        e.preventDefault();
        summarize();
      }

      // Ctrl/Cmd+L => lookup word
      if (key === 'l') {
        e.preventDefault();
        handleLookup();
      }

      // Ctrl/Cmd+Shift+S => speak
      if (key === 's' && e.shiftKey) {
        e.preventDefault();
        window.TextVoiceVoice?.speakText?.(ed.value || '');
      }
    });
  }

  function persistSummaryLength() {
    const el = qs('#summaryLength');
    if (!el) return;

    const KEY = 'textvoice.summary.length';
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) el.value = saved;
    } catch {}

    el.addEventListener('change', () => {
      try { localStorage.setItem(KEY, el.value); } catch {}
    });
  }

  function initVocabPopup() {
    const ed = getEditor();
    const popup = qs('#vocabPopup');
    const wEl = qs('#vocabPopupWord');
    const lookupBtn = qs('#vocabPopupLookup');
    if (!ed || !popup || !wEl || !lookupBtn) return;

    const hide = () => {
      popup.hidden = true;
      delete ed.dataset.selectedWord;
    };

    const show = (word, x, y) => {
      wEl.textContent = word;
      popup.style.left = `${Math.max(12, Math.min(x, window.innerWidth - 220))}px`;
      popup.style.top = `${Math.max(12, Math.min(y, window.innerHeight - 60))}px`;
      popup.hidden = false;
    };

    const onSelection = () => {
      const value = ed.value || '';
      const start = ed.selectionStart ?? 0;
      const end = ed.selectionEnd ?? 0;
      const raw = value.substring(start, end).trim();

      const word = raw.split(/\s+/)[0]?.replace(/[^A-Za-z']/g, '') || '';
      if (!word || word.length < 2) {
        hide();
        return;
      }

      // Store for lookup
      ed.dataset.selectedWord = word;

      // Position near textarea (simple + reliable)
      const rect = ed.getBoundingClientRect();
      show(word, rect.left + 16, rect.top - 14);
    };

    ed.addEventListener('mouseup', () => setTimeout(onSelection, 0));
    ed.addEventListener('keyup', () => setTimeout(onSelection, 0));
    ed.addEventListener('scroll', hide);

    document.addEventListener('click', (e) => {
      if (popup.contains(e.target)) return;
      if (e.target === ed) return;
      hide();
    });

    lookupBtn.addEventListener('click', () => {
      hide();
      handleLookup();
      // Switch to vocab panel
      document.querySelector('.navitem[data-panel="vocab"]')?.click();
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    qs('#btnLookup')?.addEventListener('click', handleLookup);
    qs('#btnSummarize')?.addEventListener('click', summarize);

    wireSummaryActions();
    wireEditorActions();

    restoreEditorFromLocal();
    wireEditorLiveUpdates();
    persistSummaryLength();
    wireHistory();
    initVocabPopup();
    wireShortcuts();
    updateStats();
  });
})();
