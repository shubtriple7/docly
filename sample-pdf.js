// sample-pdf.js — Generate a realistic Computer Networks exam revision PDF
// Uses pdf-lib (expected as global PDFLib)

window.generateSamplePdf = async function generateSamplePdf() {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;

  const pdfDoc = await PDFDocument.create();
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const helveticaOblique = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);
  const courier = await pdfDoc.embedFont(StandardFonts.Courier);

  const W = 595.28;
  const H = 841.89;
  const MARGIN = 50;
  const TEXT_W = W - 2 * MARGIN;

  // Colors
  const BLACK = rgb(0, 0, 0);
  const DARK_GRAY = rgb(0.25, 0.25, 0.25);
  const GRAY = rgb(0.45, 0.45, 0.45);
  const LIGHT_GRAY = rgb(0.92, 0.92, 0.92);
  const BLUE = rgb(0.1, 0.4, 0.7);
  const RED = rgb(0.8, 0.2, 0.2);
  const TABLE_HEADER_BG = rgb(0.12, 0.38, 0.65);
  const TABLE_ALT_BG = rgb(0.94, 0.96, 0.98);
  const WHITE = rgb(1, 1, 1);

  // Helper: draw multi-line text with word wrapping, returns new Y
  function drawWrapped(page, text, x, y, font, size, color, maxWidth) {
    const words = text.split(' ');
    let line = '';
    let curY = y;
    for (const word of words) {
      const test = line ? line + ' ' + word : word;
      const tw = font.widthOfTextAtSize(test, size);
      if (tw > maxWidth && line) {
        page.drawText(line, { x, y: curY, size, font, color });
        curY -= size + 4;
        line = word;
      } else {
        line = test;
      }
    }
    if (line) {
      page.drawText(line, { x, y: curY, size, font, color });
      curY -= size + 4;
    }
    return curY;
  }

  // Helper: draw a table
  function drawTable(page, headers, rows, x, startY, colWidths, fonts) {
    const rowH = 22;
    const headerH = 26;
    const pad = 6;
    const totalW = colWidths.reduce((a, b) => a + b, 0);
    let curY = startY;

    // Header background
    page.drawRectangle({ x, y: curY - headerH, width: totalW, height: headerH, color: TABLE_HEADER_BG });

    // Header text
    let cx = x;
    for (let i = 0; i < headers.length; i++) {
      page.drawText(headers[i], {
        x: cx + pad, y: curY - headerH + 8,
        size: 9, font: helveticaBold, color: WHITE
      });
      cx += colWidths[i];
    }
    curY -= headerH;

    // Header bottom border
    page.drawLine({ start: { x, y: curY }, end: { x: x + totalW, y: curY }, thickness: 1, color: BLUE });

    // Rows
    for (let r = 0; r < rows.length; r++) {
      // Alternating background
      if (r % 2 === 1) {
        page.drawRectangle({ x, y: curY - rowH, width: totalW, height: rowH, color: TABLE_ALT_BG });
      }
      cx = x;
      for (let c = 0; c < rows[r].length; c++) {
        page.drawText(rows[r][c], {
          x: cx + pad, y: curY - rowH + 7,
          size: 8.5, font: fonts && fonts[r] && fonts[r][c] ? fonts[r][c] : helvetica, color: DARK_GRAY
        });
        cx += colWidths[c];
      }
      // Row bottom border
      page.drawLine({ start: { x, y: curY - rowH }, end: { x: x + totalW, y: curY - rowH }, thickness: 0.5, color: rgb(0.8, 0.8, 0.8) });
      curY -= rowH;
    }

    // Outer border
    const tableH = headerH + rows.length * rowH;
    page.drawRectangle({ x, y: startY - tableH, width: totalW, height: tableH, borderColor: rgb(0.7, 0.7, 0.7), borderWidth: 1, opacity: 0 });

    // Vertical column lines
    cx = x;
    for (let i = 0; i < colWidths.length - 1; i++) {
      cx += colWidths[i];
      page.drawLine({ start: { x: cx, y: startY }, end: { x: cx, y: startY - tableH }, thickness: 0.5, color: rgb(0.75, 0.75, 0.75) });
    }

    return curY;
  }

  // Footer helper
  function drawFooter(page, pageNum) {
    page.drawLine({ start: { x: MARGIN, y: 40 }, end: { x: W - MARGIN, y: 40 }, thickness: 0.5, color: GRAY });
    page.drawText('Computer Networks — Exam Revision Notes', { x: MARGIN, y: 26, size: 8, font: helveticaOblique, color: GRAY });
    const pText = 'Page ' + pageNum;
    const pW = helvetica.widthOfTextAtSize(pText, 8);
    page.drawText(pText, { x: W - MARGIN - pW, y: 26, size: 8, font: helvetica, color: GRAY });
  }

  // =================== PAGE 1 ===================
  const page1 = pdfDoc.addPage([W, H]);
  let y = H - MARGIN;

  // Title
  page1.drawText('Computer Networks', { x: MARGIN, y, size: 24, font: helveticaBold, color: BLACK });
  y -= 30;

  // Subtitle
  y = drawWrapped(page1,
    '5-Mark Questions and Answers — Unit 4: Transport Layer | Unit 5: Application Layer',
    MARGIN, y, helveticaOblique, 14, GRAY, TEXT_W);
  y -= 10;

  // Horizontal rule
  page1.drawLine({ start: { x: MARGIN, y }, end: { x: W - MARGIN, y }, thickness: 1.5, color: BLUE });
  y -= 18;

  // Intro paragraph
  const intro = 'This document contains 49 important 5-mark questions covering Unit 4 (Transport Layer) and Unit 5 (Application Layer) of the Computer Networks syllabus. Each answer is structured with an introduction, key points with explanations, and a conclusion — the recommended format to score a perfect 5/5 in university examinations. Bullet points and tables are used for clarity. Revise these thoroughly before your exam.';
  y = drawWrapped(page1, intro, MARGIN, y, helvetica, 10, DARK_GRAY, TEXT_W);
  y -= 14;

  // Section header
  page1.drawRectangle({ x: MARGIN - 4, y: y - 4, width: TEXT_W + 8, height: 22, color: rgb(0.92, 0.95, 1) });
  page1.drawText('UNIT 4 — TRANSPORT LAYER', { x: MARGIN, y, size: 14, font: helveticaBold, color: BLUE });
  y -= 28;

  // Q1
  page1.drawText('Q1. Explain the services provided by the Transport Layer. [5 Marks]', {
    x: MARGIN, y, size: 11, font: helveticaBold, color: RED
  });
  y -= 18;

  const a1 = 'The Transport Layer (Layer 4 of the OSI model) provides end-to-end communication between processes running on different hosts. It is responsible for delivering data reliably and efficiently across the network.';
  y = drawWrapped(page1, a1, MARGIN, y, helvetica, 10, BLACK, TEXT_W);
  y -= 6;

  const bullets1 = [
    '• Connection Management — Establishes, maintains, and terminates logical connections (e.g., TCP three-way handshake).',
    '• Reliable Delivery — Ensures data arrives correctly using acknowledgements, retransmissions, and sequence numbers.',
    '• Flow Control — Prevents the sender from overwhelming the receiver using sliding window protocols.',
    '• Multiplexing / Demultiplexing — Uses port numbers to direct segments to the correct application process.',
    '• Error Detection — Employs checksums to detect corrupted segments during transmission.',
    '• Congestion Control — Adjusts transmission rate to avoid network congestion (e.g., TCP slow start, AIMD).'
  ];
  for (const b of bullets1) {
    y = drawWrapped(page1, b, MARGIN + 10, y, helvetica, 10, DARK_GRAY, TEXT_W - 10);
    y -= 2;
  }
  y -= 10;

  // Q2
  page1.drawText('Q2. Compare TCP and UDP protocols. [5 Marks]', {
    x: MARGIN, y, size: 11, font: helveticaBold, color: RED
  });
  y -= 18;

  const a2intro = 'TCP (Transmission Control Protocol) and UDP (User Datagram Protocol) are the two primary transport layer protocols. They differ significantly in reliability, overhead, and use cases:';
  y = drawWrapped(page1, a2intro, MARGIN, y, helvetica, 10, BLACK, TEXT_W);
  y -= 10;

  // TCP vs UDP comparison table
  const tableHeaders = ['Feature', 'TCP', 'UDP'];
  const tableRows = [
    ['Connection', 'Connection-oriented', 'Connectionless'],
    ['Reliability', 'Reliable (ACK, retransmit)', 'Unreliable (best-effort)'],
    ['Ordering', 'Guaranteed in-order', 'No ordering guarantee'],
    ['Speed', 'Slower (overhead)', 'Faster (minimal overhead)'],
    ['Header Size', '20-60 bytes', '8 bytes'],
    ['Flow Control', 'Yes (sliding window)', 'No'],
    ['Use Cases', 'HTTP, FTP, Email, SSH', 'DNS, VoIP, Streaming, Gaming'],
  ];
  y = drawTable(page1, tableHeaders, tableRows, MARGIN, y, [140, 170, 170]);
  y -= 8;

  const a2conclusion = 'In summary, TCP is used when reliability is critical, while UDP is preferred for speed-sensitive applications.';
  y = drawWrapped(page1, a2conclusion, MARGIN, y, helvetica, 10, DARK_GRAY, TEXT_W);

  drawFooter(page1, 1);

  // =================== PAGE 2 ===================
  const page2 = pdfDoc.addPage([W, H]);
  y = H - MARGIN;

  // Q3
  page2.drawText('Q3. Describe the TCP header format and its key fields. [5 Marks]', {
    x: MARGIN, y, size: 11, font: helveticaBold, color: RED
  });
  y -= 18;

  const a3intro = 'The TCP header is a minimum of 20 bytes (up to 60 bytes with options). Each field serves a specific purpose in ensuring reliable, ordered communication:';
  y = drawWrapped(page2, a3intro, MARGIN, y, helvetica, 10, BLACK, TEXT_W);
  y -= 6;

  const bullets3 = [
    '• Source Port (16 bits) — Identifies the sending application process.',
    '• Destination Port (16 bits) — Identifies the receiving application process.',
    '• Sequence Number (32 bits) — Tracks the byte position of the first data byte in the segment.',
    '• Acknowledgement Number (32 bits) — Contains the next byte expected from the other side.',
    '• Data Offset (4 bits) — Indicates the size of the TCP header in 32-bit words.',
    '• Flags / Control Bits (6 bits) — URG, ACK, PSH, RST, SYN, FIN (see Q4).',
    '• Window Size (16 bits) — Specifies the size of the receive window for flow control.',
    '• Checksum (16 bits) — Used for error detection over the header and data.',
    '• Urgent Pointer (16 bits) — Points to urgent data when URG flag is set.',
    '• Options (variable) — Includes MSS, window scaling, timestamps, etc.'
  ];
  for (const b of bullets3) {
    y = drawWrapped(page2, b, MARGIN + 10, y, helvetica, 10, DARK_GRAY, TEXT_W - 10);
    y -= 2;
  }
  y -= 14;

  // Q4
  page2.drawText('Q4. Explain the TCP flags (URG, ACK, PSH, RST, SYN, FIN). [5 Marks]', {
    x: MARGIN, y, size: 11, font: helveticaBold, color: RED
  });
  y -= 18;

  const a4intro = 'TCP uses six control flags (also called control bits) in the header to manage connections and data flow:';
  y = drawWrapped(page2, a4intro, MARGIN, y, helvetica, 10, BLACK, TEXT_W);
  y -= 10;

  const flagHeaders = ['Flag', 'Full Name', 'Purpose'];
  const flagRows = [
    ['URG', 'Urgent', 'Indicates urgent data; urgent pointer field is valid.'],
    ['ACK', 'Acknowledgement', 'Acknowledgement number field is valid.'],
    ['PSH', 'Push', 'Requests immediate delivery to application layer.'],
    ['RST', 'Reset', 'Aborts the connection due to an error or refusal.'],
    ['SYN', 'Synchronize', 'Initiates a connection (used in 3-way handshake).'],
    ['FIN', 'Finish', 'Sender has finished sending data; close connection.'],
  ];
  y = drawTable(page2, flagHeaders, flagRows, MARGIN, y, [60, 130, 290]);
  y -= 8;

  const a4conclusion = 'These flags are essential for TCP connection establishment (SYN), data transfer (ACK, PSH), and termination (FIN, RST).';
  y = drawWrapped(page2, a4conclusion, MARGIN, y, helvetica, 10, DARK_GRAY, TEXT_W);
  y -= 18;

  // Q5
  page2.drawText('Q5. Explain the TCP three-way handshake mechanism. [5 Marks]', {
    x: MARGIN, y, size: 11, font: helveticaBold, color: RED
  });
  y -= 18;

  const a5intro = 'The TCP three-way handshake is used to establish a reliable connection between a client and a server before data transfer begins. The three steps are:';
  y = drawWrapped(page2, a5intro, MARGIN, y, helvetica, 10, BLACK, TEXT_W);
  y -= 6;

  const steps5 = [
    '1. SYN — The client sends a segment with the SYN flag set and an initial sequence number (ISN). This signals the client\'s desire to establish a connection. (Client -> Server)',
    '2. SYN-ACK — The server responds with both SYN and ACK flags set. It acknowledges the client\'s ISN and sends its own ISN. This confirms the server is ready. (Server -> Client)',
    '3. ACK — The client sends an acknowledgement of the server\'s ISN. The connection is now established and data transfer can begin. (Client -> Server)',
  ];
  for (const s of steps5) {
    y = drawWrapped(page2, s, MARGIN + 10, y, helvetica, 10, DARK_GRAY, TEXT_W - 10);
    y -= 6;
  }
  y -= 4;

  const a5conclusion = 'After the three-way handshake, a full-duplex TCP connection exists. Both sides have agreed on initial sequence numbers and window sizes, and data can flow in both directions simultaneously. Connection teardown uses a similar four-step process with FIN and ACK flags.';
  y = drawWrapped(page2, a5conclusion, MARGIN, y, helvetica, 10, DARK_GRAY, TEXT_W);

  drawFooter(page2, 2);

  // Save and return
  return await pdfDoc.save();
};
