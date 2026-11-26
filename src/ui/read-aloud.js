import { element, button, field } from './document-tool-controls.js';
import { searchablePageText } from '../viewer/document-pdf-tools.js';

export function readingSentences(text) {
  const result = [];
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' });
  for (const { segment } of segmenter.segment(text)) {
    let sentence = segment.trim();
    while (sentence.length > 700) {
      const boundary = sentence.lastIndexOf(' ', 700);
      const end = boundary > 0 ? boundary : 700;
      result.push(sentence.slice(0, end));
      sentence = sentence.slice(end).trimStart();
    }
    if (sentence) result.push(sentence);
  }
  return result;
}

export function readAloud(parent) {
  element('h3', 'Read aloud', parent);
  const app = this.app;
  const doc = app.getActiveDocument();
  const pdf = app.pdfViewer.pdfDoc;
  if (doc?.type !== 'pdf' || !pdf || app.pdfViewer.activePdfId !== doc.id) {
    element('p', 'Open a PDF to listen to its text.', parent);
    return;
  }
  let page = app.thumbnails.activePageNum || 1;
  let sentences = [];
  let current = 0;
  let version = 0;
  let mode = 'idle';
  let audio = null;
  let utterance = null;
  let url = null;
  let nextAudio = null;
  const controls = element('div', '', parent);
  controls.className = 'document-tools-organizer-actions';
  const progress = element('p', '', parent);
  const status = element('p', '', parent);
  status.setAttribute('role', 'status');
  const rate = element('select');
  for (const option of [0.7, 0.85, 1, 1.15, 1.35, 1.6, 1.8]) element('option', option + '×', rate).value = option;
  rate.value = '1';
  field(parent, 'Reading speed', rate);
  const transcript = element('p', '', parent);
  transcript.className = 'read-aloud-transcript';
  const update = () => {
    progress.textContent = 'Page ' + page + ' of ' + pdf.numPages +
      (sentences.length ? ' · Sentence ' + (Math.min(current, sentences.length - 1) + 1) + ' of ' + sentences.length : '');
    play.textContent = mode === 'playing' ? 'Pause' : mode === 'paused' ? 'Resume' : 'Play';
    play.disabled = mode === 'loading' || sentences.length === 0;
    stopButton.disabled = mode === 'idle' || sentences.length === 0;
    previous.disabled = page <= 1;
    next.disabled = page >= pdf.numPages;
    [...transcript.children].forEach((span, index) => {
      if (index === current && mode !== 'idle') span.setAttribute('aria-current', 'true');
      else span.removeAttribute('aria-current');
    });
    const active = transcript.children[current];
    if (active && mode !== 'idle') {
      const pane = transcript.getBoundingClientRect();
      const position = active.getBoundingClientRect();
      if (position.top < pane.top || position.bottom > pane.bottom) transcript.scrollTop += position.top - pane.top;
    }
  };
  const releaseAudio = () => {
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute('src');
      audio = null;
    }
    if (url) { URL.revokeObjectURL(url); url = null; }
  };
  const stop = () => {
    version++;
    releaseAudio();
    if (utterance) window.speechSynthesis?.cancel();
    utterance = null;
    nextAudio = null;
    mode = 'idle';
  };
  const synthesize = (index, speed) => window.electronAPI?.synthesizeReading
    ? window.electronAPI.synthesizeReading(sentences[index], speed).then(bytes => ({ bytes }), error => ({ error }))
    : Promise.resolve({});
  const speak = async () => {
    const ticket = version;
    if (current >= sentences.length) {
      stop();
      current = 0;
      status.textContent = 'Finished reading this page.';
      update();
      return;
    }
    releaseAudio();
    mode = 'loading';
    update();
    status.textContent = 'Preparing speech…';
    const speed = Number(rate.value);
    try {
      const result = await (nextAudio?.index === current && nextAudio.speed === speed ? nextAudio.result : synthesize(current, speed));
      if (version !== ticket) return;
      nextAudio = null;
      const finish = () => {
        if (ticket !== version) return;
        utterance = null;
        current++;
        speak();
      };
      if (result.bytes) {
        const stream = new Blob([result.bytes], { type: 'audio/wav' });
        url = URL.createObjectURL(stream);
        audio = new window.Audio(url);
        audio.onended = finish;
        audio.onerror = () => {
          if (ticket !== version) return;
          stop();
          status.textContent = 'The local audio could not be played.';
          update();
        };
        await audio.play();
        if (ticket !== version) return;
        if (current + 1 < sentences.length) {
          nextAudio = { index: current + 1, speed, result: synthesize(current + 1, speed) };
        }
      } else {
        const voice = window.speechSynthesis?.getVoices().find((voice) => voice.localService);
        if (!voice) throw result.error || new Error('No installed speech voice is available.');
        utterance = new window.SpeechSynthesisUtterance(sentences[current]);
        utterance.voice = voice;
        utterance.rate = speed;
        utterance.onend = finish;
        utterance.onerror = () => {
          if (ticket !== version) return;
          stop();
          status.textContent = 'The installed voice could not read this sentence.';
          update();
        };
        window.speechSynthesis.speak(utterance);
      }
      mode = 'playing';
      status.textContent = 'Reading aloud.';
      update();
    } catch (error) {
      if (ticket !== version) return;
      stop();
      status.textContent = error.message;
      update();
    }
  };
  const play = button('Play', controls, async () => {
    if (mode === 'playing') {
      if (audio) audio.pause();
      else window.speechSynthesis?.pause();
      mode = 'paused';
      status.textContent = 'Paused.';
      update();
    } else if (mode === 'paused') {
      const ticket = version;
      try {
        if (audio) await audio.play();
        else window.speechSynthesis?.resume();
        if (ticket !== version) return;
        mode = 'playing';
        status.textContent = 'Reading aloud.';
        update();
      } catch (error) {
        stop();
        status.textContent = error.message;
        update();
      }
    } else speak();
  });
  play.classList.add('workspace-button-primary');
  const stopButton = button('Stop', controls, () => {
    stop();
    current = 0;
    status.textContent = 'Stopped.';
    update();
  });
  const load = (destination) => {
    stop();
    page = destination;
    sentences = [];
    current = 0;
    transcript.replaceChildren();
    update();
    status.textContent = 'Loading page text…';
    this.run(async (signal, getWorker) => {
      const content = await searchablePageText(await pdf.getPage(destination), getWorker);
      signal.throwIfAborted();
      sentences = readingSentences(content);
      for (const sentence of sentences) {
        element('span', sentence, transcript);
        transcript.append(' ');
      }
      status.textContent = sentences.length ? '' : 'This page has no readable text.';
      update();
    }, status, reload);
  };
  const previous = button('Previous page', controls, () => {
    app.pdfViewer.scrollToPage(page - 1);
    load(page - 1);
  });
  const next = button('Next page', controls, () => {
    app.pdfViewer.scrollToPage(page + 1);
    load(page + 1);
  });
  const reload = button('Reload page text', controls, () => load(page));
  this.cleanupView = stop;
  load(page);
}
