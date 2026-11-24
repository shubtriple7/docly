# Docly Optional Cloud Sync Architecture Specification

**Status:** Proposed Architecture (Phase 5 Architectural Design — Not yet implemented in client)  
**Author:** Lead Systems Architect, Docly Desktop Editors  
**Target Systems:** Windows, macOS, Linux, Self-Hosted Docker Instances  
**Security Model:** Zero-Knowledge End-to-End Encryption (E2EE) with Client-Side Key Derivation  

---

## 1. Executive Summary & Core Principles

Docly is architected from inception as an offline-first, private desktop suite. Cloud sync in Docly is an strictly optional, opt-in layer designed for users who want seamless multi-device synchronization across desktops and laptops without forfeiting privacy, sovereignty, or control.

### Guiding Principles:
1. **Zero-Knowledge Architecture:** The sync server possesses zero ability to read, index, or inspect user documents, revisions, highlights, flashcards, or exam clusters. All payloads are encrypted on the client device before transit.
2. **Offline-First Resilience:** Network disconnects, airplane mode, and slow cellular hot-spots never block editing, reading, or study workflows. The local database (`userData/docly_study_store.json`, `userData/session_journal.json`, and local file system) remains the authoritative source of truth.
3. **Conflict-Free Convergence:** Simultaneous edits across multiple devices converge deterministically using Conflict-Free Replicated Data Types (CRDTs) and State Vector clocks, eliminating data-loss merge conflicts.
4. **Self-Hostable Sovereignty:** Users and academic institutions can host their own sync backend via a lightweight Docker container (FastAPI / Node.js + PostgreSQL + MinIO/S3), completely independent of third-party SaaS cloud platforms.

---

## 2. Cryptographic Architecture & Threat Model

```
+-------------------------------------------------------------------------+
|                              Docly Client                               |
|                                                                         |
|  [User Passphrase] ---> [Argon2id KDF] ---> [Master Key (MK)]           |
|                                                     |                   |
|                      +------------------------------+                   |
|                      |                                                  |
|                      v                                                  |
|             [Device Key Pair]                                           |
|       (Ed25519 Sign / X25519 ECDH)                                      |
|                      |                                                  |
|                      v                                                  |
|           [Per-Document Symmetric Key]                                 |
|             (AES-256-GCM / 256-bit)                                     |
|                      |                                                  |
|       +--------------+--------------+                                   |
|       |                             |                                   |
|       v                             v                                   |
| [PDF / DOCX Payload]     [Study Metadata (JSON)]                        |
|       |                             |                                   |
|       +--------------+--------------+                                   |
|                      v                                                  |
|          [Encrypted Ciphertext + Auth Tag]                              |
+----------------------|--------------------------------------------------+
                       | TLS 1.3 (WSS / HTTPS)
                       v
+-------------------------------------------------------------------------+
|                           Docly Sync Server                             |
|                                                                         |
|  - Authenticates via opaque Bearer JWT (Zero-Knowledge proof)          |
|  - Stores encrypted blobs in S3/MinIO bucket (Opaque UUIDs)             |
|  - Maintains Vector Clock index in PostgreSQL table                    |
|  - Broadcasts delta notifications over WebSocket topic rooms            |
|  - CANNOT decrypt file contents, filenames, or study notes             |
+-------------------------------------------------------------------------+
```

### 2.1 Key Derivation Function (KDF)
- **Algorithm:** `Argon2id` (RFC 9106)
- **Parameters:** Memory: 64 MB (`m=65536`), Iterations: 3 (`t=3`), Parallelism: 4 (`p=4`).
- **Salt:** 32-byte cryptographically secure random salt generated on first account setup and stored in local secure vault.
- **Master Encryption Key (MEK):** 256-bit symmetric key derived from user passphrase + salt.

### 2.2 Per-Document & Study Data Encryption
- **Algorithm:** Authenticated Encryption with Associated Data (AEAD) using `AES-256-GCM` (or `XChaCha20-Poly1305`).
- **Nonce/IV:** Unique 96-bit CSPRNG nonce per payload revision.
- **Additional Authenticated Data (AAD):** Document content fingerprint (SHA-256 hash) + Schema Version (`v=1`) + Client Device ID.
- **Zero-Knowledge Guarantee:** The sync server only stores `opaque_doc_id` (SHA-256 of fingerprint + user salt), encrypted payload, vector clock, and ciphertext size. Even under total server compromise, user documents and annotations remain cryptographically unrecoverable.

---

## 3. Data Synchronization Engine (CRDTs & Vector Clocks)

Docly data splits into two distinct categories:

### 3.1 Binary Document Synchronization (LWW-Register with Chunk Deduplication)
- Large files (PDFs, DOCX, XLSX, PPTX) utilize Content-Defined Chunking (FastCDC with 64KB target chunk size).
- Each chunk is hashed with BLAKE3 and encrypted before transmission. Unchanged chunks between document saves are deduplicated, drastically minimizing upload bandwidth.
- Document state uses a Last-Write-Wins (LWW) register backed by lamport logical timestamps.

### 3.2 Study Metadata Synchronization (State-Based CRDTs)
Study metadata (highlights, revision notes, tags, flashcards, SM-2 repetition schedules, exam questions, and Pomodoro statistics) synchronizes concurrently across devices using State-based CRDTs:

1. **Highlights & Notes (OR-Set / Observed-Remove Set):**
   - Each highlight receives a globally unique UUID: `id = uuidv4()`.
   - Additions add `(id, timestamp, authorDevice, highlightRecord)`.
   - Removals add `(id, tombstoneTimestamp)`.
   - When resolving concurrent edits to the same highlight note, the note with the highest logical timestamp wins without dropping the highlight.
2. **Flashcard SM-2 Schedule (Max-Timestamp Convergence):**
   - Flashcards store `repetitions`, `easeFactor`, `intervalDays`, and `lastReviewedTimestamp`.
   - On sync, the entry with the latest `lastReviewedTimestamp` supersedes earlier reviews, ensuring reviews performed on mobile/laptop seamlessly advance the review queue on desktop.
3. **Past-Paper Topic Clusters:**
   - Topic cluster merges and renames propagate as immutable operation events (`cluster:rename`, `cluster:merge`), replayed deterministically against the cluster tree.

---

## 4. WebSocket Synchronization Protocol

The client communicates with the sync server via persistent WebSocket connections (`wss://sync.docly.internal/v1/sync`):

### 4.1 Sync Handshake Frame
```json
{
  "type": "CLIENT_HELLO",
  "client_id": "win-desktop-01",
  "app_version": "1.0.0",
  "auth_token": "eyJhbGciOi...",
  "vector_clock": {
    "win-desktop-01": 142,
    "laptop-mac-02": 89
  }
}
```

### 4.2 Server Response (Delta Manifest)
```json
{
  "type": "SERVER_DELTA_MANIFEST",
  "server_vector": {
    "win-desktop-01": 142,
    "laptop-mac-02": 95
  },
  "changes": [
    {
      "opaque_doc_id": "8f3e2b1a9c4d...",
      "payload_type": "study_metadata",
      "version": 95,
      "size_bytes": 1420,
      "download_url": "/api/v1/blobs/8f3e2b1a9c4d/rev-95"
    }
  ]
}
```

### 4.3 Delta Push Frame (Client to Server)
```json
{
  "type": "CLIENT_PUSH_DELTAS",
  "doc_fingerprint_hash": "8f3e2b1a9c4d...",
  "encrypted_payload_base64": "U2FsdGVkX1+...",
  "nonce_base64": "q83hN...",
  "auth_tag_base64": "Lz91K...",
  "lamport_time": 143,
  "client_device": "win-desktop-01"
}
```

---

## 5. Self-Hostable Backend Reference Architecture

For privacy-sensitive organizations, universities, and self-hosters:

### 5.1 Docker Compose Specification
```yaml
version: '3.8'

services:
  docly-sync-gateway:
    image: docly/sync-gateway:latest
    restart: always
    environment:
      - DATABASE_URL=postgresql://docly:secret@postgres:5432/docly_sync
      - S3_ENDPOINT=http://minio:9000
      - S3_BUCKET=docly-encrypted-store
      - S3_ACCESS_KEY=docly-minio-key
      - S3_SECRET_KEY=docly-minio-secret
      - MAX_PAYLOAD_SIZE_MB=100
    ports:
      - "8443:8443"
    depends_on:
      - postgres
      - minio

  postgres:
    image: postgres:16-alpine
    restart: always
    environment:
      - POSTGRES_USER=docly
      - POSTGRES_PASSWORD=secret
      - POSTGRES_DB=docly_sync
    volumes:
      - docly-pgdata:/var/lib/postgresql/data

  minio:
    image: minio/minio:latest
    restart: always
    command: server /data --console-address ":9001"
    environment:
      - MINIO_ROOT_USER=docly-minio-key
      - MINIO_ROOT_PASSWORD=docly-minio-secret
    volumes:
      - docly-s3data:/data

volumes:
  docly-pgdata:
  docly-s3data:
```

### 5.2 Database Relational Schema (PostgreSQL)
```sql
CREATE TABLE accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_hash VARCHAR(64) UNIQUE NOT NULL, -- SHA-256 of username + pepper
    salt_hex VARCHAR(64) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE sync_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID REFERENCES accounts(id) ON DELETE CASCADE,
    device_name VARCHAR(64) NOT NULL,
    last_seen_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE encrypted_blobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID REFERENCES accounts(id) ON DELETE CASCADE,
    opaque_doc_id VARCHAR(64) NOT NULL,
    blob_s3_key VARCHAR(256) NOT NULL,
    lamport_timestamp BIGINT NOT NULL,
    iv_hex VARCHAR(32) NOT NULL,
    auth_tag_hex VARCHAR(32) NOT NULL,
    size_bytes BIGINT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT uq_doc_lamport UNIQUE (account_id, opaque_doc_id, lamport_timestamp)
);
```

---

## 6. Implementation Phasing Strategy

| Milestone | Scope | Deliverables |
|---|---|---|
| **Phase 5 (Current)** | Architecture & Threat Specification | `/docs/cloud-sync.md` completed, reviewed, and versioned. |
| **Phase 6.0** | Cryptographic Primitives Library | WebCrypto / libsodium integration in `src/sync/crypto.js` (Argon2id, AES-256-GCM, Keyring). |
| **Phase 6.1** | CRDT Metadata Synchronizer | State-based delta engine for highlights, study notes, and flashcard queues. |
| **Phase 6.2** | Self-Hosted Gateway Server | Production FastAPI Docker stack with WebSocket broker and S3 blob storage. |
| **Phase 6.3** | UI Integration & Key Management | Sync Settings tab in preferences, device QR-code pairing, and account recovery phrase generator. |

---

## 7. Conclusion

This architecture ensures that Docly maintains 100% offline autonomy and absolute user privacy while establishing a mathematically sound, tamper-proof, and conflict-free foundation for multi-device collaboration and cloud synchronization.
