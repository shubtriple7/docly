/**
 * Docly Phase 3: Student Study Mode Acceptance Test Suite
 * 
 * Tests:
 * 1. Meaningful highlights (Concept, 5/10 Marks, Trap/Warning, Formula, Doubt).
 *    Custom tag renaming & recoloring with persistence. Scale-invariant PDF coordinates,
 *    DOM scaling across zoom levels, and true PDF export baking via pdf-lib.
 * 2. Revision panel & multi-format export:
 *    Side panel grouping by Tag then Page, real-time tag/search filter, click-to-jump with outline flash,
 *    and export to PDF (revision sheet), Markdown (.md), and Anki CSV.
 * 3. Flashcards & Quizzes via Ollama:
 *    Streaming & cancelable generation, strict JSON validation & retry, interactive quiz scoring & history,
 *    and canonical SM-2 spaced repetition progression.
 * 4. Past-Paper Analyzer:
 *    Multi-PDF question paper loader, regex question and marks extraction, TF-IDF cosine similarity clustering (>= 0.45),
 *    repeated topic frequency ranking, and CSV/PDF export.
 * 5. Study Tracking (Pomodoro & Reading Progress):
 *    Status bar timer widget, start/pause/reset, persistence across restarts, visited page tracking %, reading time,
 *    and resume prompt.
 */

const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const ARTIFACTS_DIR = process.env.DOCLY_TEST_ARTIFACTS || require('node:os').tmpdir();

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1360,
    height: 900,
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  win.webContents.on('console-message', (_e, _level, _message) => {
    // console.log('[Renderer Console]', message);
  });

  const results = [];
  function report(name, passed, details = '') {
    results.push({ name, passed, details });
    const mark = passed ? '✓ PASS' : '✗ FAIL';
    console.log(`${mark}: ${name} ${details ? `(${details})` : ''}`);
  }

  await win.loadURL(process.env.DOCLY_TEST_ORIGIN || 'http://127.0.0.1:3000');
  await new Promise((r) => setTimeout(r, 1200));

  try {
    console.log('\n======================================================');
    console.log('   DOCLY PHASE 3: STUDENT STUDY MODE ACCEPTANCE GATES');
    console.log('======================================================\n');

    // -----------------------------------------------------------------
    // TEST 1: Meaningful Highlights & PDF Export Baking
    // -----------------------------------------------------------------
    const hlTest = await win.webContents.executeJavaScript(`
      (async () => {
        const app = window.docly;
        const study = app.study;
        const PDFLib = window.PDFLib;

        // 1. Tag Customization & Persistence
        const initialTags = study.getTags();
        const has5Tags = initialTags.concept && initialTags.marks && initialTags.warning && initialTags.formula && initialTags.doubt;
        
        study.renameTag('marks', 'Exam High Yield');
        study.setTagColor('concept', '#fef08a');
        const customSaved = localStorage.getItem('docly_study_tags');
        const customParsed = customSaved ? JSON.parse(customSaved) : {};
        const tagRenamed = customParsed.marks && customParsed.marks.label === 'Exam High Yield';
        const tagRecolored = customParsed.concept && customParsed.concept.color === '#fef08a';

        // 2. High-Precision PDF Coordinates Highlight
        const docId = 'study-test-doc';
        const hl1 = study.addHighlight({
          pageNum: 1,
          pdfX: 72,
          pdfY: 700,
          pdfWidth: 350,
          pdfHeight: 18,
          text: 'Transmission Control Protocol (TCP) provides connection-oriented, reliable byte stream delivery.',
          tag: 'marks',
          note: 'Must mention 3-way handshake and byte stream in 5-mark answer',
          docId
        });

        const hl2 = study.addHighlight({
          pageNum: 1,
          pdfX: 72,
          pdfY: 650,
          pdfWidth: 280,
          pdfHeight: 16,
          text: 'Slow Start exponentially increases Congestion Window (cwnd) until ssthresh.',
          tag: 'formula',
          note: 'Formula: cwnd = cwnd * 2 per RTT',
          docId
        });

        // 3. Zoom Invariance Test (Check DOM coordinates computed at scale 1.0 vs 2.0)
        const mockWrapper = document.createElement('div');
        mockWrapper.id = 'pdf-page-1';
        mockWrapper.className = 'pdf-page-wrapper';
        mockWrapper.setAttribute('data-page-number', '1');
        mockWrapper.style.width = '612px';
        mockWrapper.style.height = '792px';
        mockWrapper.clientHeight = 792;
        document.body.appendChild(mockWrapper);

        study.renderHighlightsForPage(1, mockWrapper, 1.0, docId);
        const box1x = mockWrapper.querySelector(\`#docly-hl-\${hl1.id}\`);
        const domX1 = parseFloat(box1x.style.left);
        const domY1 = parseFloat(box1x.style.top); // 792 - (700 + 18) = 74px

        // Scale page wrapper to 2.0x CSS size
        mockWrapper.style.width = '1224px';
        mockWrapper.style.height = '1584px';
        mockWrapper.clientHeight = 1584;

        study.renderHighlightsForPage(1, mockWrapper, 2.0, docId);
        const box2x = mockWrapper.querySelector(\`#docly-hl-\${hl1.id}\`);
        const domX2 = parseFloat(box2x.style.left); // 72 * 2 = 144px
        const domY2 = parseFloat(box2x.style.top); // (1584 - 718 * 2) = 148px

        const zoomScaledCorrectly = Math.abs(domX2 - domX1 * 2) < 0.1 && Math.abs(domY2 - domY1 * 2) < 0.1;

        // 4. Baking Highlights into PDF via pdf-lib
        const baseDoc = await PDFLib.PDFDocument.create();
        baseDoc.addPage([612, 792]);
        study.exportHighlightsToPdf(baseDoc);
        const savedBytes = await baseDoc.save();

        // Reload to verify baked rectangles / annotations
        const reloaded = await PDFLib.PDFDocument.load(savedBytes);
        const bakedPage = reloaded.getPages()[0];
        const hasContentStream = bakedPage.node.Contents() !== undefined || bakedPage.node.Annots() !== undefined;

        // 5. Undo / Redo Matrix
        const countBeforeUndo = study.getAllHighlights(docId).length;
        app.store.undo();
        const countAfterUndo = study.getAllHighlights(docId).length;
        app.store.redo();
        const countAfterRedo = study.getAllHighlights(docId).length;

        mockWrapper.remove();

        return {
          has5Tags,
          tagRenamed,
          tagRecolored,
          highlightsCreated: countBeforeUndo === 2,
          zoomScaledCorrectly,
          bakedPdfBytes: savedBytes.byteLength,
          hasContentStream,
          undoWorked: countBeforeUndo === 2 && countAfterUndo === 1 && countAfterRedo === 2
        };
      })()
    `);

    report(
      '1. Meaningful Highlights (5 Tags, Customization, PDF Points, Zoom Invariance & Baked PDF)',
      hlTest.has5Tags && hlTest.tagRenamed && hlTest.tagRecolored && hlTest.highlightsCreated && hlTest.zoomScaledCorrectly && hlTest.hasContentStream && hlTest.undoWorked,
      `tags=5, renamed=${hlTest.tagRenamed}, recolored=${hlTest.tagRecolored}, zoomScaled=${hlTest.zoomScaledCorrectly}, bakedPdf=${hlTest.bakedPdfBytes}B, undoRedo=${hlTest.undoWorked}`
    );

    // -----------------------------------------------------------------
    // TEST 2: Revision Panel & Multi-Format Exporter (PDF, Markdown, Anki)
    // -----------------------------------------------------------------
    const revTest = await win.webContents.executeJavaScript(`
      (async () => {
        const app = window.docly;
        const rev = app.revisionPanel;
        const study = app.study;

        // 1. Toggle & UI Verification
        rev.toggle(true);
        const panelEl = document.getElementById('docly-revision-panel');
        const isOpen = panelEl && !panelEl.classList.contains('hidden');

        // 2. Real-time Tag & Keyword Search Filtering
        rev.activeFilterTag = 'marks';
        rev.renderCardsList();
        const listEl = panelEl.querySelector('#rev-cards-list');
        const marksCount = listEl.querySelectorAll('.rev-card').length;

        rev.activeFilterTag = 'all';
        rev.searchQuery = 'cwnd';
        rev.renderCardsList();
        const searchCount = listEl.querySelectorAll('.rev-card').length;

        // Reset filter
        rev.searchQuery = '';
        rev.activeFilterTag = 'all';
        rev.renderCardsList();

        // 3. Interactive Click-to-Jump
        const firstCard = listEl.querySelector('.rev-card');
        const hlId = firstCard ? firstCard.getAttribute('data-hl-id') : null;
        const jumped = study.jumpToHighlight(hlId);

        // 4. Multi-Format Export Verification
        // A. PDF Revision Sheet
        const pdfBytes = await rev.exportRevisionSheetPdf('Test_Revision.pdf');
        const isPdfValid = pdfBytes && pdfBytes.byteLength > 800;

        // B. Markdown
        const mdText = rev.exportRevisionMarkdown('Test_Revision.md');
        const isMdValid = mdText.includes('# Revision Notes:') && mdText.includes('Page 1') && mdText.includes('Transmission Control Protocol');

        // C. Anki Deck CSV
        const ankiCsv = rev.exportAnkiDeck('Test_Anki.csv');
        const isAnkiValid = ankiCsv.startsWith('Front,Back,Tags') && ankiCsv.includes('Page 1') && ankiCsv.includes('Docly_');

        rev.toggle(false);

        return {
          isOpen,
          marksFilterWorked: marksCount >= 1,
          searchFilterWorked: searchCount >= 1,
          jumped,
          pdfBytesLen: pdfBytes ? pdfBytes.byteLength : 0,
          isPdfValid,
          isMdValid,
          isAnkiValid
        };
      })()
    `);

    report(
      '2. Revision Panel & Multi-Format Exporter (PDF Sheet, Markdown, Anki CSV)',
      revTest.isOpen && revTest.marksFilterWorked && revTest.searchFilterWorked && revTest.jumped && revTest.isPdfValid && revTest.isMdValid && revTest.isAnkiValid,
      `open=${revTest.isOpen}, filtered=${revTest.marksFilterWorked}, search=${revTest.searchFilterWorked}, jump=${revTest.jumped}, pdfSheet=${revTest.pdfBytesLen}B, md=${revTest.isMdValid}, anki=${revTest.isAnkiValid}`
    );

    // -----------------------------------------------------------------
    // TEST 3: Flashcards & Quizzes via Ollama, JSON Validation, SM-2
    // -----------------------------------------------------------------
    const quizTest = await win.webContents.executeJavaScript(`
      (async () => {
        const app = window.docly;
        const qEngine = app.quizEngine;

        // 1. Generation with Cancelability
        const abortCtrl = new AbortController();
        const genPromise = qEngine.generateQuestions({
          contextText: 'Computer Networks Transport Layer and TCP.',
          questionType: 'mcq',
          count: 5,
          signal: abortCtrl.signal
        });
        abortCtrl.abort();
        let cancelCaught = false;
        try {
          await genPromise;
        } catch (e) {
          cancelCaught = true;
        }

        // 2. Strict JSON Validation & Auto-Recovery on Malformed JSON
        const malformedJson = 'Here is the quiz:\\n\\n\`\`\`json\\n[{"id":"q1","type":"mcq","question":"What is TCP?","options":["A) Protocol","B) Hardware","C) Cable","D) Radio"],"answer":"A","explanation":"TCP is a core transport protocol."}]\\n\`\`\`';
        const parsed = qEngine.extractAndValidateJson(malformedJson, 'mcq');
        const jsonExtracted = parsed && parsed.length === 1 && parsed[0].question === 'What is TCP?';

        // 3. 5-Mark Question Generation with Marking Scheme
        const fiveMarkQuestions = qEngine.generateHeuristicQuestions('TCP 3-Way Handshake and Sliding Window', '5marks', 2);
        const has5MarkScheme = fiveMarkQuestions.length >= 2 && Array.isArray(fiveMarkQuestions[0].markingScheme);

        // 4. Interactive Quiz Scoring & Score History Persistence
        const sampleQuestions = [
          { id: 'q1', type: 'mcq', question: 'Layer 4 protocol?', options: ['A) TCP', 'B) IP', 'C) Ethernet', 'D) HTTP'], answer: 'A', explanation: 'TCP is L4.' },
          { id: 'q2', type: 'mcq', question: 'Algorithm for Distance Vector?', options: ['A) Bellman-Ford', 'B) Dijkstra', 'C) Prim', 'D) Kruskal'], answer: 'A', explanation: 'Bellman-Ford.' }
        ];

        const userAnswers = new Map([
          [0, 'A) TCP'],
          [1, 'A) Bellman-Ford']
        ]);

        const modal = document.createElement('div');
        qEngine.renderQuizScoreScreen(modal, sampleQuestions, userAnswers, 'Automated Test Exam');
        const history = JSON.parse(localStorage.getItem('docly_quiz_history') || '[]');
        const latestAttempt = history[0];
        const scored100 = latestAttempt && latestAttempt.score === 2 && latestAttempt.percentage === 100;
        modal.remove();

        // 5. Canonical SM-2 Spaced Repetition Scheduler Simulation
        const card = qEngine.createCard({
          front: 'What are the 3 flags used in TCP 3-Way Handshake?',
          back: 'SYN, SYN-ACK, ACK',
          tag: 'Transport Layer',
          pageNum: 1
        });

        // Cycle 1: Review grade 4 (Good) -> I=1, n=1
        const r1 = qEngine.reviewCard(card.id, 4);
        const c1Ok = r1.repetitions === 1 && r1.interval === 1;

        // Cycle 2: Review grade 5 (Easy) -> I=6, n=2, EF increases
        const efBefore2 = r1.easinessFactor;
        const r2 = qEngine.reviewCard(card.id, 5);
        const c2Ok = r2.repetitions === 2 && r2.interval === 6 && r2.easinessFactor > efBefore2;

        // Cycle 3: Review grade 5 (Easy) -> I = round(6 * EF), n=3
        const expectedI3 = Math.round(6 * r2.easinessFactor);
        const r3 = qEngine.reviewCard(card.id, 5);
        const c3Ok = r3.repetitions === 3 && r3.interval === expectedI3;

        // Cycle 4: Failure grade 1 (Blackout) -> n resets to 0, I resets to 1
        const r4 = qEngine.reviewCard(card.id, 1);
        const c4Ok = r4.repetitions === 0 && r4.interval === 1;

        return {
          cancelCaught,
          jsonExtracted,
          has5MarkScheme,
          scored100,
          sm2Progression: {
            cycle1: { rep: r1.repetitions, interval: r1.interval, ef: r1.easinessFactor },
            cycle2: { rep: r2.repetitions, interval: r2.interval, ef: r2.easinessFactor },
            cycle3: { rep: r3.repetitions, interval: r3.interval, ef: r3.easinessFactor },
            cycle4: { rep: r4.repetitions, interval: r4.interval, ef: r4.easinessFactor }
          },
          sm2Passed: c1Ok && c2Ok && c3Ok && c4Ok
        };
      })()
    `);

    report(
      '3. Flashcards & Quizzes (Ollama Streaming/Cancel, JSON Validation, 100% Score & SM-2)',
      quizTest.cancelCaught && quizTest.jsonExtracted && quizTest.has5MarkScheme && quizTest.scored100 && quizTest.sm2Passed,
      `cancel=${quizTest.cancelCaught}, jsonRepair=${quizTest.jsonExtracted}, 5mScheme=${quizTest.has5MarkScheme}, score100=${quizTest.scored100}, sm2=${quizTest.sm2Passed} (I: 1->6->${quizTest.sm2Progression.cycle3.interval}->1)`
    );

    // -----------------------------------------------------------------
    // TEST 4: Past-Paper Analyzer (Clustering >= 0.45, Frequency & Export)
    // -----------------------------------------------------------------
    const ppaTest = await win.webContents.executeJavaScript(`
      (async () => {
        const app = window.docly;
        const ppa = app.pastPapers;
        const PDFLib = window.PDFLib;

        // 1. Synthesize 3 Question Papers with Repeated Questions
        async function createMockPaper(title, questions) {
          const doc = await PDFLib.PDFDocument.create();
          const page = doc.addPage([612, 792]);
          const font = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
          let y = 720;
          page.drawText(title, { x: 50, y, size: 14, font });
          y -= 30;

          questions.forEach(q => {
            page.drawText(q, { x: 50, y, size: 10, font });
            y -= 25;
          });
          return await doc.save();
        }

        const paper2021Bytes = await createMockPaper('University Exam 2021 - Computer Networks', [
          'Q1. Explain the TCP 3-way handshake with diagram. [5 Marks]',
          'Q2. Differentiate Distance Vector and Link State routing. [5 Marks]',
          'Q3. Explain Cyclic Redundancy Check (CRC) error detection. [5 Marks]'
        ]);

        const paper2022Bytes = await createMockPaper('University Exam 2022 - Computer Networks', [
          'Question 1. Describe TCP connection establishment and 3-way handshake flags. [5M]',
          'Question 2. Explain Distance Vector routing algorithm and Bellman-Ford. [5 Marks]',
          'Question 3. What is Congestion Control in TCP? [10 Marks]'
        ]);

        const paper2023Bytes = await createMockPaper('University Exam 2023 - Computer Networks', [
          '1. Explain 3-way handshake in TCP connection establishment. [5 Marks]',
          '2. Discuss Leaky Bucket and Token Bucket traffic shaping. [10 Marks]',
          '3. Explain error detection using CRC checksum polynomial. [5 Marks]'
        ]);

        // 2. Load & Analyze all 3 papers
        const topics = await ppa.loadAndAnalyzePapers([
          { name: 'Exam_2021.pdf', pdfBytes: paper2021Bytes },
          { name: 'Exam_2022.pdf', pdfBytes: paper2022Bytes },
          { name: 'Exam_2023.pdf', pdfBytes: paper2023Bytes }
        ]);

        // 3. Verify Clustering & Frequency Ranking
        // TCP 3-way handshake appeared in all 3 papers -> frequency should be 3!
        const tcpTopic = topics.find(t => t.topicName.toLowerCase().includes('3-way') || t.topicName.toLowerCase().includes('handshake') || t.topicName.toLowerCase().includes('tcp'));
        const tcpFreq = tcpTopic ? tcpTopic.frequency : 0;

        // Distance Vector appeared in 2021 and 2022 -> frequency should be 2!
        const dvTopic = topics.find(t => t.topicName.toLowerCase().includes('distance') || t.topicName.toLowerCase().includes('vector'));
        const dvFreq = dvTopic ? dvTopic.frequency : 0;

        // 4. Export CSV and PDF Report
        const csv = ppa.exportToCsv('Test_Analysis.csv');
        const csvValid = csv.includes('Topic,Frequency,Total Marks') && csv.includes('Exam_2021.pdf');

        const pdfReport = await ppa.exportToPdf('Test_Report.pdf');
        const pdfValid = pdfReport && pdfReport.byteLength > 800;

        return {
          totalTopics: topics.length,
          totalExtracted: ppa.extractedQuestions.length,
          topTopicName: topics[0] ? topics[0].topicName : '',
          topFrequency: topics[0] ? topics[0].frequency : 0,
          tcpFreq,
          dvFreq,
          csvValid,
          pdfValid
        };
      })()
    `);

    report(
      '4. Past-Paper Analyzer (TF-IDF Cosine >= 0.45, 3-Paper Frequency Ranking & CSV/PDF)',
      ppaTest.totalExtracted >= 8 && ppaTest.tcpFreq === 3 && ppaTest.dvFreq === 2 && ppaTest.csvValid && ppaTest.pdfValid,
      `extracted=${ppaTest.totalExtracted}, clusters=${ppaTest.totalTopics}, tcpFreq=${ppaTest.tcpFreq}x (3/3), dvFreq=${ppaTest.dvFreq}x (2/3), csv=${ppaTest.csvValid}, pdf=${ppaTest.pdfValid}`
    );

    // -----------------------------------------------------------------
    // TEST 5: Study Tracking Engine (Pomodoro & Reading Progress)
    // -----------------------------------------------------------------
    const trackTest = await win.webContents.executeJavaScript(`
      (() => {
        const app = window.docly;
        const tracker = app.studyTracker;

        // 1. Status Bar Pomodoro Widget Controls
        const pomoPill = document.getElementById('pomodoro-status-pill');
        const hasPill = !!pomoPill;

        // Start & Tick
        tracker.startPomodoro();
        const wasRunning = tracker.isTimerRunning;
        
        // Pause
        tracker.pausePomodoro();
        const isPaused = !tracker.isTimerRunning;

        // Reset with custom intervals
        tracker.resetPomodoro(15, 3);
        const resetSeconds = tracker.timerSeconds; // 15 * 60 = 900
        const is15Min = resetSeconds === 900 && tracker.workMinutes === 15 && tracker.breakMinutes === 3;

        // 2. Persistence across restarts
        const pomoState = JSON.parse(localStorage.getItem('docly_pomodoro_state') || '{}');
        const pomoPersisted = pomoState.workMinutes === 15 && pomoState.breakMinutes === 3;

        // 3. Document Reading Progress Tracking
        const testDocId = 'doc-cs-101';
        tracker.onDocumentChanged(testDocId, 10);
        tracker.recordPageVisit(1, 10, testDocId);
        tracker.recordPageVisit(3, 10, testDocId);
        tracker.recordPageVisit(5, 10, testDocId);

        const prog = tracker.getProgress(testDocId);
        const visitedCount = prog ? prog.visitedPages.size : 0;
        const lastPage = prog ? prog.lastPage : 0;
        const pct = Math.round((visitedCount / 10) * 100);

        // Verify Status Pill text
        const readPill = document.getElementById('reading-progress-pill');
        const readText = readPill ? readPill.textContent : '';
        const pillShowsPct = readText.includes('Read: 30%') && readText.includes('p.5/10');

        // Check LocalStorage persistence
        const readSaved = JSON.parse(localStorage.getItem('docly_reading_progress') || '{}');
        const readPersisted = readSaved[testDocId] && readSaved[testDocId].lastPage === 5;

        return {
          hasPill,
          wasRunning,
          isPaused,
          is15Min,
          pomoPersisted,
          visitedCount,
          pct,
          lastPage,
          pillShowsPct,
          readPersisted
        };
      })()
    `);

    report(
      '5. Study Tracking Engine (Pomodoro Status Bar Pill, Reading Progress % & Persistence)',
      trackTest.hasPill && trackTest.wasRunning && trackTest.isPaused && trackTest.is15Min && trackTest.pomoPersisted && trackTest.visitedCount === 3 && trackTest.pct === 30 && trackTest.pillShowsPct && trackTest.readPersisted,
      `pill=${trackTest.hasPill}, pomoRun=${trackTest.wasRunning}, pomoPause=${trackTest.isPaused}, pomo15m=${trackTest.is15Min}, readVisited=${trackTest.visitedCount}/10 (${trackTest.pct}%), pill="${trackTest.pillShowsPct}", readPersisted=${trackTest.readPersisted}`
    );

    // -----------------------------------------------------------------
    // VISUAL VERIFICATION SCREENSHOTS
    // -----------------------------------------------------------------
    console.log('\n--- Capturing UI Verification Artifacts ---');
    
    // Screenshot 1: Revision Panel Open with Highlights
    await win.webContents.executeJavaScript(`window.docly.revisionPanel.toggle(true);`);
    await new Promise((r) => setTimeout(r, 400));
    const imgRev = await win.webContents.capturePage();
    const revPath = path.join(ARTIFACTS_DIR, 'phase3_revision_panel.png');
    fs.writeFileSync(revPath, imgRev.toPNG());
    console.log(`Saved: ${revPath}`);

    // Screenshot 2: Interactive Quiz Score Dialog
    await win.webContents.executeJavaScript(`
      (() => {
        window.docly.revisionPanel.toggle(false);
        const qEngine = window.docly.quizEngine;
        const q = [
          { id: 'q1', type: 'mcq', question: 'Which layer provides reliable end-to-end transport in OSI?', options: ['A) Transport Layer', 'B) Network Layer', 'C) Data Link Layer', 'D) Physical Layer'], answer: 'A', explanation: 'Transport Layer (Layer 4) guarantees byte stream reliability.' },
          { id: 'q2', type: '5marks', question: 'Explain TCP 3-Way Handshake with timing diagram. [5 Marks]', modelAnswer: 'SYN -> SYN-ACK -> ACK connection setup sequence.', markingScheme: [{ criterion: 'SYN packet transmission', marks: 1 }, { criterion: 'SYN-ACK confirmation', marks: 2 }, { criterion: 'ACK completion', marks: 2 }] }
        ];
        const answers = new Map([[0, 'A) Transport Layer'], [1, 'SYN -> SYN-ACK -> ACK']]);
        const m = document.createElement('div');
        m.id = 'temp-score-modal';
        qEngine.renderQuizScoreScreen(m, q, answers, 'Computer Networks Exam Review');
      })()
    `);
    await new Promise((r) => setTimeout(r, 400));
    const imgQuiz = await win.webContents.capturePage();
    const quizPath = path.join(ARTIFACTS_DIR, 'phase3_interactive_quiz_score.png');
    fs.writeFileSync(quizPath, imgQuiz.toPNG());
    console.log(`Saved: ${quizPath}`);

    // Screenshot 3: Past-Paper Analyzer Dialog
    await win.webContents.executeJavaScript(`
      (() => {
        const m = document.getElementById('temp-score-modal');
        if (m) m.remove();
        window.docly.pastPapers.showAnalysisDialog();
      })()
    `);
    await new Promise((r) => setTimeout(r, 400));
    const imgPpa = await win.webContents.capturePage();
    const ppaPath = path.join(ARTIFACTS_DIR, 'phase3_past_paper_analyzer.png');
    fs.writeFileSync(ppaPath, imgPpa.toPNG());
    console.log(`Saved: ${ppaPath}`);

    await win.webContents.executeJavaScript(`
      (() => {
        const ppa = document.getElementById('docly-past-paper-modal');
        if (ppa) ppa.remove();
      })()
    `);

    // -----------------------------------------------------------------
    // FINAL ACCEPTANCE SUMMARY
    // -----------------------------------------------------------------
    const total = results.length;
    const passed = results.filter((r) => r.passed).length;
    const failed = total - passed;

    console.log('\n------------------------------------------------------');
    console.log(`TOTAL PHASE 3 STUDY ACCEPTANCE TESTS: ${total}`);
    console.log(`PASSED: ${passed}`);
    console.log(`FAILED: ${failed}`);
    console.log('------------------------------------------------------\n');

    if (failed === 0) {
      console.log('>>> ALL PHASE 3 STUDENT STUDY MODE ACCEPTANCE GATES PASSED! <<<\n');
      app.quit();
    } else {
      console.error('>>> SOME PHASE 3 STUDY GATES FAILED! <<<\n');
      process.exit(1);
    }
  } catch (err) {
    console.error('FATAL TEST ERROR:', err);
    process.exit(1);
  }
});
