/**
 * Docly PDF Decryptor
 * Standard Security Handler Decryption (PDF 1.4 - 1.7, V=1/2, R=2/3, 40-bit/128-bit RC4).
 * Decrypts all object streams in memory, strips encryption dictionary, and produces
 * a clean unencrypted PDF that loads directly in pdf-lib without ignoreEncryption.
 */

const PAD = new Uint8Array([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a
]);

// Pure JS RC4 cipher
export function rc4(key, data) {
  const S = new Uint8Array(256);
  for (let i = 0; i < 256; i++) S[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + key[i % key.length]) & 255;
    const tmp = S[i];
    S[i] = S[j];
    S[j] = tmp;
  }
  let i = 0;
  j = 0;
  const out = new Uint8Array(data.length);
  for (let k = 0; k < data.length; k++) {
    i = (i + 1) & 255;
    j = (j + S[i]) & 255;
    const tmp = S[i];
    S[i] = S[j];
    S[j] = tmp;
    out[k] = data[k] ^ S[(S[i] + S[j]) & 255];
  }
  return out;
}

// Pure JS MD5 implementation
export function md5(data) {
  let bytes;
  if (typeof data === 'string') {
    bytes = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i) & 0xff;
  } else if (data instanceof Uint8Array) {
    bytes = data;
  } else if (Array.isArray(data)) {
    bytes = new Uint8Array(data);
  } else {
    bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }

  function safeAdd(x, y) {
    const lsw = (x & 0xffff) + (y & 0xffff);
    const msw = (x >> 16) + (y >> 16) + (lsw >> 16);
    return (msw << 16) | (lsw & 0xffff);
  }
  function bitRol(num, cnt) {
    return (num << cnt) | (num >>> (32 - cnt));
  }
  function md5cmn(q, a, b, x, s, t) {
    return safeAdd(bitRol(safeAdd(safeAdd(a, q), safeAdd(x, t)), s), b);
  }
  function md5ff(a, b, c, d, x, s, t) {
    return md5cmn((b & c) | (~b & d), a, b, x, s, t);
  }
  function md5gg(a, b, c, d, x, s, t) {
    return md5cmn((b & d) | (c & ~d), a, b, x, s, t);
  }
  function md5hh(a, b, c, d, x, s, t) {
    return md5cmn(b ^ c ^ d, a, b, x, s, t);
  }
  function md5ii(a, b, c, d, x, s, t) {
    return md5cmn(c ^ (b | ~d), a, b, x, s, t);
  }

  const nWords = ((bytes.length + 8) >> 6) + 1;
  const words = new Int32Array(nWords * 16);
  for (let i = 0; i < bytes.length; i++) {
    words[i >> 2] |= (bytes[i] & 0xff) << ((i % 4) * 8);
  }
  words[bytes.length >> 2] |= 0x80 << ((bytes.length % 4) * 8);
  words[nWords * 16 - 2] = (bytes.length * 8) & 0xffffffff;
  words[nWords * 16 - 1] = Math.floor((bytes.length * 8) / 0x100000000);

  let a = 1732584193;
  let b = -271733879;
  let c = -1732584194;
  let d = 271733878;

  for (let i = 0; i < words.length; i += 16) {
    const olda = a;
    const oldb = b;
    const oldc = c;
    const oldd = d;

    a = md5ff(a, b, c, d, words[i + 0], 7, -680876936);
    d = md5ff(d, a, b, c, words[i + 1], 12, -389564586);
    c = md5ff(c, d, a, b, words[i + 2], 17, 606105819);
    b = md5ff(b, c, d, a, words[i + 3], 22, -1044525330);
    a = md5ff(a, b, c, d, words[i + 4], 7, -176418897);
    d = md5ff(d, a, b, c, words[i + 5], 12, 1200080426);
    c = md5ff(c, d, a, b, words[i + 6], 17, -1473231341);
    b = md5ff(b, c, d, a, words[i + 7], 22, -45705983);
    a = md5ff(a, b, c, d, words[i + 8], 7, 1770035416);
    d = md5ff(d, a, b, c, words[i + 9], 12, -1958414417);
    c = md5ff(c, d, a, b, words[i + 10], 17, -42063);
    b = md5ff(b, c, d, a, words[i + 11], 22, -1990404162);
    a = md5ff(a, b, c, d, words[i + 12], 7, 1804603682);
    d = md5ff(d, a, b, c, words[i + 13], 12, -40341101);
    c = md5ff(c, d, a, b, words[i + 14], 17, -1502002290);
    b = md5ff(b, c, d, a, words[i + 15], 22, 1236535329);

    a = md5gg(a, b, c, d, words[i + 1], 5, -165796510);
    d = md5gg(d, a, b, c, words[i + 6], 9, -1069501632);
    c = md5gg(c, d, a, b, words[i + 11], 14, 643717713);
    b = md5gg(b, c, d, a, words[i + 0], 20, -373897302);
    a = md5gg(a, b, c, d, words[i + 5], 5, -701558691);
    d = md5gg(d, a, b, c, words[i + 10], 9, 38016083);
    c = md5gg(c, d, a, b, words[i + 15], 14, -660478335);
    b = md5gg(b, c, d, a, words[i + 4], 20, -405537848);
    a = md5gg(a, b, c, d, words[i + 9], 5, 568446438);
    d = md5gg(d, a, b, c, words[i + 14], 9, -1019803690);
    c = md5gg(c, d, a, b, words[i + 3], 14, -187363961);
    b = md5gg(b, c, d, a, words[i + 8], 20, 1163531501);
    a = md5gg(a, b, c, d, words[i + 13], 5, -1444681467);
    d = md5gg(d, a, b, c, words[i + 2], 9, -51403784);
    c = md5gg(c, d, a, b, words[i + 7], 14, 1735328473);
    b = md5gg(b, c, d, a, words[i + 12], 20, -1926607734);

    a = md5hh(a, b, c, d, words[i + 5], 4, -378558);
    d = md5hh(d, a, b, c, words[i + 8], 11, -2022574463);
    c = md5hh(c, d, a, b, words[i + 11], 16, 1839030562);
    b = md5hh(b, c, d, a, words[i + 14], 23, -35309556);
    a = md5hh(a, b, c, d, words[i + 1], 4, -1530992060);
    d = md5hh(d, a, b, c, words[i + 4], 11, 1272893353);
    c = md5hh(c, d, a, b, words[i + 7], 16, -155497632);
    b = md5hh(b, c, d, a, words[i + 10], 23, -1094730640);
    a = md5hh(a, b, c, d, words[i + 13], 4, 681279174);
    d = md5hh(d, a, b, c, words[i + 0], 11, -358537222);
    c = md5hh(c, d, a, b, words[i + 3], 16, -722521979);
    b = md5hh(b, c, d, a, words[i + 6], 23, 76029189);
    a = md5hh(a, b, c, d, words[i + 9], 4, -640364487);
    d = md5hh(d, a, b, c, words[i + 12], 11, -421815835);
    c = md5hh(c, d, a, b, words[i + 15], 16, 530742520);
    b = md5hh(b, c, d, a, words[i + 2], 23, -995338651);

    a = md5ii(a, b, c, d, words[i + 0], 6, -198630844);
    d = md5ii(d, a, b, c, words[i + 7], 10, 1126891415);
    c = md5ii(c, d, a, b, words[i + 14], 15, -1416354905);
    b = md5ii(b, c, d, a, words[i + 5], 21, -57434055);
    a = md5ii(a, b, c, d, words[i + 12], 6, 1700485571);
    d = md5ii(d, a, b, c, words[i + 3], 10, -1894986606);
    c = md5ii(c, d, a, b, words[i + 10], 15, -1051523);
    b = md5ii(b, c, d, a, words[i + 1], 21, -2054922799);
    a = md5ii(a, b, c, d, words[i + 8], 6, 1873313359);
    d = md5ii(d, a, b, c, words[i + 15], 10, -30611744);
    c = md5ii(c, d, a, b, words[i + 6], 15, -1560198380);
    b = md5ii(b, c, d, a, words[i + 13], 21, 1309151649);
    a = md5ii(a, b, c, d, words[i + 4], 6, -145523070);
    d = md5ii(d, a, b, c, words[i + 11], 10, -1120210379);
    c = md5ii(c, d, a, b, words[i + 2], 15, 718787259);
    b = md5ii(b, c, d, a, words[i + 9], 21, -343485551);

    a = safeAdd(a, olda);
    b = safeAdd(b, oldb);
    c = safeAdd(c, oldc);
    d = safeAdd(d, oldd);
  }

  const out = new Uint8Array(16);
  const outWords = [a, b, c, d];
  for (let i = 0; i < 16; i++) {
    out[i] = (outWords[i >> 2] >> ((i % 4) * 8)) & 0xff;
  }
  return out;
}

function padPassword(pwd) {
  const buf = new Uint8Array(32);
  const pStr = pwd || '';
  const len = Math.min(pStr.length, 32);
  for (let i = 0; i < len; i++) buf[i] = pStr.charCodeAt(i) & 0xff;
  if (len < 32) {
    buf.set(PAD.subarray(0, 32 - len), len);
  }
  return buf;
}

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

/**
 * Decrypts password-protected PDF bytes into standard, clean, unencrypted PDF bytes.
 */
export function decryptPdf(pdfBytes, password) {
  const buf = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);
  // Convert to binary string
  let str = '';
  const chunkSize = 8192;
  for (let i = 0; i < buf.length; i += chunkSize) {
    str += String.fromCharCode.apply(null, buf.subarray(i, i + chunkSize));
  }

  // Find trailer and /Encrypt
  const trailerMatch = str.match(/trailer[\s\S]*?>>/);
  if (!trailerMatch) {
    throw new Error('No trailer found in PDF');
  }
  const trailerStr = trailerMatch[0];
  const encryptRefMatch = trailerStr.match(/\/Encrypt\s+(\d+)\s+(\d+)\s+R/);
  if (!encryptRefMatch) {
    return buf; // Already unencrypted
  }
  const encryptObjNum = parseInt(encryptRefMatch[1], 10);
  const encryptGenNum = parseInt(encryptRefMatch[2], 10);

  // Find Encrypt dictionary object
  const encObjRegex = new RegExp(`${encryptObjNum}\\s+${encryptGenNum}\\s+obj[\\s\\S]*?>>\\s*endobj`);
  const encObjMatch = str.match(encObjRegex);
  if (!encObjMatch) {
    throw new Error('Encrypt object not found');
  }
  const encDictStr = encObjMatch[0];

  const oMatch = encDictStr.match(/\/O\s*<([0-9a-fA-F]+)>/);
  const uMatch = encDictStr.match(/\/U\s*<([0-9a-fA-F]+)>/);
  const pMatch = encDictStr.match(/\/P\s+(-?\d+)/);
  const vMatch = encDictStr.match(/\/V\s+(\d+)/);
  const rMatch = encDictStr.match(/\/R\s+(\d+)/);
  const lenMatch = encDictStr.match(/\/Length\s+(\d+)/);

  if (!oMatch || !uMatch || !pMatch) {
    throw new Error('Invalid Encrypt dictionary');
  }

  const O = hexToBytes(oMatch[1]);
  const U = hexToBytes(uMatch[1]);
  const P = parseInt(pMatch[1], 10);
  const V = vMatch ? parseInt(vMatch[1], 10) : 1;
  const R = rMatch ? parseInt(rMatch[1], 10) : 2;
  const keyBits = lenMatch ? parseInt(lenMatch[1], 10) : (V === 1 ? 40 : 128);
  const keyLen = keyBits / 8;

  const idMatch = trailerStr.match(/\/ID\s*\[\s*<([0-9a-fA-F]+)>/);
  const fileId = idMatch ? hexToBytes(idMatch[1]) : new Uint8Array(16);

  // Compute encryption key
  const pBuf = padPassword(password);
  const pBytes = new Uint8Array(4);
  const view = new DataView(pBytes.buffer);
  view.setInt32(0, P, true); // little endian

  // Concat for hash
  const totalHashLen = 32 + O.length + 4 + fileId.length;
  const hashIn = new Uint8Array(totalHashLen);
  let pos = 0;
  hashIn.set(pBuf, pos); pos += 32;
  hashIn.set(O, pos); pos += O.length;
  hashIn.set(pBytes, pos); pos += 4;
  hashIn.set(fileId, pos); pos += fileId.length;

  let encKey = md5(hashIn).subarray(0, keyLen);
  if (R >= 3) {
    for (let i = 0; i < 50; i++) {
      encKey = md5(encKey).subarray(0, keyLen);
    }
  }

  // Verify password using U string
  const checkU = rc4(encKey, PAD);
  const cmpLen = R === 2 ? 32 : 16;
  let matches = true;
  for (let i = 0; i < cmpLen; i++) {
    if (checkU[i] !== U[i]) {
      matches = false;
      break;
    }
  }

  if (!matches) {
    const err = new Error('Incorrect password');
    err.name = 'PasswordException';
    throw err;
  }

  // Decrypt streams
  let decryptedStr = str;
  const objRegex = /(\d+)\s+(\d+)\s+obj([\s\S]*?)endobj/g;
  let match;
  const replacements = [];

  while ((match = objRegex.exec(str)) !== null) {
    const objNum = parseInt(match[1], 10);
    const genNum = parseInt(match[2], 10);
    const objBody = match[3];

    if (objNum === encryptObjNum && genNum === encryptGenNum) continue;

    const streamIdx = objBody.indexOf('stream');
    if (streamIdx !== -1) {
      const streamStart = match.index + match[1].length + 1 + match[2].length + 5 + streamIdx;
      let dataStart = streamStart + 6;
      if (str[dataStart] === '\r' && str[dataStart + 1] === '\n') dataStart += 2;
      else if (str[dataStart] === '\n') dataStart += 1;

      const endStreamIdx = str.indexOf('endstream', dataStart);
      if (endStreamIdx !== -1) {
        let dataEnd = endStreamIdx;
        if (str[dataEnd - 1] === '\n') dataEnd--;
        if (str[dataEnd - 1] === '\r') dataEnd--;

        const rawStreamStr = str.substring(dataStart, dataEnd);
        const rawStreamBytes = new Uint8Array(rawStreamStr.length);
        for (let i = 0; i < rawStreamStr.length; i++) {
          rawStreamBytes[i] = rawStreamStr.charCodeAt(i) & 0xff;
        }

        const numBuf = new Uint8Array(5);
        numBuf[0] = objNum & 0xff;
        numBuf[1] = (objNum >> 8) & 0xff;
        numBuf[2] = (objNum >> 16) & 0xff;
        numBuf[3] = genNum & 0xff;
        numBuf[4] = (genNum >> 8) & 0xff;

        const objHashIn = new Uint8Array(encKey.length + 5);
        objHashIn.set(encKey, 0);
        objHashIn.set(numBuf, encKey.length);

        const objKey = md5(objHashIn).subarray(0, Math.min(encKey.length + 5, 16));
        const decStreamBytes = rc4(objKey, rawStreamBytes);

        let decStreamStr = '';
        for (let i = 0; i < decStreamBytes.length; i += chunkSize) {
          decStreamStr += String.fromCharCode.apply(null, decStreamBytes.subarray(i, i + chunkSize));
        }

        replacements.push({
          dataStart,
          dataEnd,
          decStr: decStreamStr
        });
      }
    }
  }

  // Apply replacements backwards
  replacements.sort((a, b) => b.dataStart - a.dataStart);
  for (const rep of replacements) {
    decryptedStr = decryptedStr.substring(0, rep.dataStart) + rep.decStr + decryptedStr.substring(rep.dataEnd);
  }

  // Remove /Encrypt reference from trailer
  decryptedStr = decryptedStr.replace(/\/Encrypt\s+\d+\s+\d+\s+R/, '');
  // Replace Encrypt object with null
  const dummyEncObj = `${encryptObjNum} ${encryptGenNum} obj\nnull\nendobj`;
  decryptedStr = decryptedStr.replace(encObjRegex, dummyEncObj);

  // Return decrypted Uint8Array
  const outBytes = new Uint8Array(decryptedStr.length);
  for (let i = 0; i < decryptedStr.length; i++) {
    outBytes[i] = decryptedStr.charCodeAt(i) & 0xff;
  }

  return outBytes;
}
