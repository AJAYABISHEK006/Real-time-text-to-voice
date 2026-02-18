/* voice.js - Text-to-Speech + Speech-to-Text (Web Speech API) */
(() => {
  'use strict';

  const { qs, toast } = window.TextVoiceUI || {};

  function safeQs(sel) {
    return (typeof qs === 'function') ? qs(sel) : document.querySelector(sel);
  }

  const editor = () => safeQs('#editor');

  // ----------------------------
  // Text to Speech (SpeechSynthesis)
  // ----------------------------
  const synth = window.speechSynthesis;
  let voices = [];
  let currentUtterance = null;

  function setTtsState(msg) {
    const el = safeQs('#ttsState');
    if (el) el.textContent = msg;
  }

  function populateVoices() {
    const select = safeQs('#voiceSelect');
    if (!select || !synth) return;

    voices = synth.getVoices();
    if (!voices.length) return;

    const current = select.value;
    select.innerHTML = '';

    for (const v of voices) {
      const opt = document.createElement('option');
      opt.value = v.name;
      opt.textContent = `${v.name} (${v.lang})${v.default ? ' • default' : ''}`;
      select.appendChild(opt);
    }

    // Restore saved voice if possible
    try {
      const saved = localStorage.getItem(LS_VOICE);
      if (saved) select.value = saved;
    } catch {}

    // Keep prior selection if possible
    if (current) {
      const exists = Array.from(select.options).some(o => o.value === current);
      if (exists) select.value = current;
    }
  }

  function getSelectedVoice() {
    const select = safeQs('#voiceSelect');
    if (!select) return null;
    const name = select.value;
    return voices.find(v => v.name === name) || null;
  }

  function getRate() {
    const r = safeQs('#rate');
    const val = r ? Number(r.value) : 1;
    return Number.isFinite(val) ? val : 1;
  }

  const LS_RATE = 'textvoice.tts.rate';
  const LS_VOICE = 'textvoice.tts.voice';

  function updateRateLabel() {
    const el = safeQs('#rateValue');
    if (!el) return;
    el.textContent = getRate().toFixed(2);
  }

  function restoreTtsPrefs() {
    const rate = safeQs('#rate');
    const select = safeQs('#voiceSelect');

    try {
      const savedRate = localStorage.getItem(LS_RATE);
      if (savedRate && rate) rate.value = String(savedRate);
    } catch {}

    // voice restore after voices are populated
    try {
      const savedVoice = localStorage.getItem(LS_VOICE);
      if (savedVoice && select) select.value = savedVoice;
    } catch {}

    updateRateLabel();
  }

  function persistTtsPrefs() {
    const rate = safeQs('#rate');
    const select = safeQs('#voiceSelect');

    rate?.addEventListener('change', () => {
      try { localStorage.setItem(LS_RATE, String(rate.value)); } catch {}
    });

    select?.addEventListener('change', () => {
      try { localStorage.setItem(LS_VOICE, String(select.value)); } catch {}
    });
  }

  function stopTts() {
    if (!synth) return;
    synth.cancel();
    currentUtterance = null;
    setTtsState('Stopped');
  }

  function speakText(text) {
    if (!synth) {
      toast?.({ kind: 'error', title: 'Not supported', message: 'SpeechSynthesis is not supported in this browser.' });
      return;
    }

    const t = (text ?? '').trim();
    if (!t) {
      toast?.({ kind: 'error', title: 'No text', message: 'Please enter text in the editor.' });
      return;
    }

    stopTts();

    const u = new SpeechSynthesisUtterance(t);
    const v = getSelectedVoice();
    if (v) u.voice = v;
    u.rate = getRate();

    u.onstart = () => setTtsState('Playing…');
    u.onpause = () => setTtsState('Paused');
    u.onresume = () => setTtsState('Playing…');
    u.onend = () => setTtsState('Done');
    u.onerror = () => {
      setTtsState('Error');
      toast?.({ kind: 'error', title: 'TTS Error', message: 'Unable to play speech.' });
    };

    currentUtterance = u;
    synth.speak(u);
  }

  function pauseTts() {
    if (!synth) return;
    if (synth.speaking && !synth.paused) {
      synth.pause();
      setTtsState('Paused');
    }
  }

  function resumeTts() {
    if (!synth) return;
    if (synth.paused) {
      synth.resume();
      setTtsState('Playing…');
    }
  }

  // ----------------------------
  // Speech to Text (SpeechRecognition)
  // ----------------------------
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let isRecording = false;

  function setSttUI(recording) {
    const btn = safeQs('#btnSpeakToWrite');
    const pill = safeQs('#sttPill');
    if (btn) btn.disabled = recording;
    if (pill) pill.hidden = !recording;
  }

  function initRecognition() {
    if (!SpeechRecognition) return null;
    const r = new SpeechRecognition();
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.lang = 'en-US';
    return r;
  }

  function startDictation() {
    if (!SpeechRecognition) {
      toast?.({ kind: 'error', title: 'Not supported', message: 'SpeechRecognition is not supported in this browser.' });
      return;
    }
    if (isRecording) return;

    recognition = initRecognition();
    if (!recognition) return;

    isRecording = true;
    setSttUI(true);

    let finalTranscript = '';
    let interimTranscript = '';

    recognition.onresult = (event) => {
      interimTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript ?? '';
        if (res.isFinal) finalTranscript += text;
        else interimTranscript += text;
      }

      // Live preview into editor without committing duplicates.
      const ed = editor();
      if (!ed) return;

      const base = ed.dataset.sttBase ?? ed.value;
      ed.dataset.sttBase = base;
      ed.value = base + (base && (finalTranscript || interimTranscript) ? ' ' : '') + (finalTranscript + interimTranscript).trim();
    };

    recognition.onerror = (e) => {
      toast?.({ kind: 'error', title: 'Mic error', message: e.error || 'Speech recognition error.' });
    };

    recognition.onend = () => {
      // Commit final text and clear base marker
      const ed = editor();
      if (ed) delete ed.dataset.sttBase;

      isRecording = false;
      setSttUI(false);
      toast?.({ kind: 'success', title: 'Dictation', message: 'Stopped listening.' });
    };

    try {
      toast?.({ kind: 'success', title: 'Dictation', message: 'Listening… speak now.' });
      recognition.start();
    } catch {
      isRecording = false;
      setSttUI(false);
      toast?.({ kind: 'error', title: 'Dictation', message: 'Could not start microphone. Check permissions.' });
    }
  }

  // ----------------------------
  // Wire DOM
  // ----------------------------
  document.addEventListener('DOMContentLoaded', () => {
    // Voices are sometimes loaded async
    if (synth) {
      populateVoices();
      synth.onvoiceschanged = populateVoices;
    }

    restoreTtsPrefs();
    persistTtsPrefs();

    const rate = safeQs('#rate');
    if (rate) {
      updateRateLabel();
      rate.addEventListener('input', updateRateLabel);
    }

    safeQs('#btnPlay')?.addEventListener('click', () => speakText(editor()?.value || ''));
    safeQs('#btnPause')?.addEventListener('click', pauseTts);
    safeQs('#btnResume')?.addEventListener('click', resumeTts);
    safeQs('#btnStop')?.addEventListener('click', stopTts);

    safeQs('[data-action="speak"]')?.addEventListener('click', () => speakText(editor()?.value || ''));

    safeQs('#btnSpeakToWrite')?.addEventListener('click', startDictation);
  });

  window.TextVoiceVoice = {
    speakText,
    stopTts,
  };
})();
