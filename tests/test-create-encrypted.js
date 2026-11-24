const crypto = require('crypto');
const fs = require('fs');

const PAD = Buffer.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a
]);

function rc4(key, data) {
  const S = [];
  for (let i = 0; i < 256; i++) S[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + key[i % key.length]) % 256;
    [S[i], S[j]] = [S[j], S[i]];
  }
  let i = 0;
  j = 0;
  const out = Buffer.alloc(data.length);
  for (let k = 0; k < data.length; k++) {
    i = (i + 1) % 256;
    j = (j + S[i]) % 256;
    [S[i], S[j]] = [S[j], S[i]];
    out[k] = data[k] ^ S[(S[i] + S[j]) % 256];
  }
  return out;
}

function padPassword(pwd) {
  const buf = Buffer.alloc(32);
  const pBuf = Buffer.from(pwd, 'latin1');
  const len = Math.min(pBuf.length, 32);
  pBuf.copy(buf, 0, 0, len);
  if (len < 32) {
    PAD.copy(buf, len, 0, 32 - len);
  }
  return buf;
}

function computeEncryptionKey(password, ownerKey, permissions, fileId, keyLen = 5) {
  const pBuf = padPassword(password);
  const md5 = crypto.createHash('md5');
  md5.update(pBuf);
  md5.update(ownerKey);
  const pBytes = Buffer.alloc(4);
  pBytes.writeInt32LE(permissions, 0);
  md5.update(pBytes);
  md5.update(fileId);
  const hash = md5.digest();
  return hash.slice(0, keyLen);
}

function createEncryptedPdf(password) {
  const fileId = crypto.randomBytes(16);
  const permissions = -44;
  const ownerPadded = padPassword(password);
  const ownerKey = crypto.createHash('md5').update(ownerPadded).digest().slice(0, 5);
  const O = rc4(ownerKey, padPassword(password));
  
  const encKey = computeEncryptionKey(password, O, permissions, fileId, 5);
  const U = rc4(encKey, PAD);

  function encObj(num, gen, data) {
    const numBuf = Buffer.alloc(5);
    numBuf[0] = num & 0xff;
    numBuf[1] = (num >> 8) & 0xff;
    numBuf[2] = (num >> 16) & 0xff;
    numBuf[3] = gen & 0xff;
    numBuf[4] = (gen >> 8) & 0xff;
    const objHash = crypto.createHash('md5').update(Buffer.concat([encKey, numBuf])).digest();
    const objKey = objHash.slice(0, Math.min(encKey.length + 5, 16));
    return rc4(objKey, data);
  }

  const streamContent = Buffer.from('BT /F1 18 Tf 50 700 Td (Decrypted Secret Exam Content) Tj ET');
  const encStream = encObj(5, 0, streamContent);

  const o1 = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  const o2 = '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n';
  const o3 = '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 5 0 R /Resources << /Font << /F1 4 0 R >> >> >>\nendobj\n';
  const o4 = '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n';
  const o5 = `5 0 obj\n<< /Length ${encStream.length} >>\nstream\n` + encStream.toString('binary') + '\nendstream\nendobj\n';
  const o6 = `6 0 obj\n<< /Filter /Standard /V 1 /R 2 /O <${O.toString('hex')}> /U <${U.toString('hex')}> /P ${permissions} >>\nendobj\n`;

  let out = '%PDF-1.4\n';
  const offsets = [];
  offsets.push(out.length);
  out += o1;
  offsets.push(out.length);
  out += o2;
  offsets.push(out.length);
  out += o3;
  offsets.push(out.length);
  out += o4;
  offsets.push(out.length);
  out += o5;
  offsets.push(out.length);
  out += o6;

  const startxref = out.length;
  out += `xref\n0 7\n0000000000 65535 f \n`;
  for (let i = 0; i < 6; i++) {
    out += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  const idHex = fileId.toString('hex');
  out += `trailer\n<< /Size 7 /Root 1 0 R /Encrypt 6 0 R /ID [<${idHex}> <${idHex}>] >>\nstartxref\n${startxref}\n%%EOF\n`;

  return Buffer.from(out, 'binary');
}

module.exports = { createEncryptedPdf, rc4 };

if (require.main === module) {
  const encBytes = createEncryptedPdf('Secret123');
  fs.writeFileSync('d:/Dripradar/pdf-reader/tests/encrypted_sample.pdf', encBytes);
  console.log('Encrypted PDF generated successfully, size:', encBytes.length);
}
