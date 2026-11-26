import { globalStudyStore } from '../core/study-store.js';

const backupType = 'docly-library-backup';
export const maxBackupBytes = 16 * 1024 * 1024;
const validId = (value) => typeof value === 'string' && /^[\w-]{1,128}$/.test(value) &&
  !['__proto__', 'constructor', 'prototype'].includes(value);
const fingerprint = (value) => typeof value === 'string' && /^fp_[\w-]{1,100}$/.test(value);
const text = (value, limit = 16000) => typeof value === 'string' ? value.slice(0, limit) : '';
const page = (value) => Number.isInteger(value) && value > 0 ? value : 1;
const number = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const list = (value) => Array.isArray(value) ? value.slice(0, 20000) : [];
const map = (value) => value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : [];

function cleanSource(source) {
  if (!fingerprint(source?.fingerprint)) return null;
  return { fingerprint: source.fingerprint, title: text(source.title, 255), pageNum: page(source.pageNum),
    highlightId: validId(source.highlightId) ? source.highlightId : undefined };
}

function cleanStudy(study) {
  return {
    highlights: Object.fromEntries(map(study?.highlights).filter(([key]) => fingerprint(key)).map(([key, entries]) =>
      [key, list(entries).filter((item) => validId(item?.id)).map((item) => ({
        id: item.id, docId: key, pageNum: page(item.pageNum), text: text(item.text), note: text(item.note),
        tag: validId(item.tag) ? item.tag : 'concept', createdAt: number(item.createdAt),
        pdfX: number(item.pdfX), pdfY: number(item.pdfY), pdfWidth: Math.max(4, number(item.pdfWidth)),
        pdfHeight: Math.max(4, number(item.pdfHeight))
      }))])),
    readingLibrary: Object.fromEntries(map(study?.readingLibrary).filter(([key]) => fingerprint(key)).map(([key, item]) =>
      [key, { title: text(item?.title, 255), fingerprint: key, pageNum: page(item?.pageNum),
        bookmarks: list(item?.bookmarks).filter((mark) => validId(mark?.id)).map((mark) =>
          ({ id: mark.id, label: text(mark.label, 120), pageNum: page(mark.pageNum) })) }])),
    flashcards: list(study?.flashcards).filter((card) => validId(card?.id) && typeof card.front === 'string' && typeof card.back === 'string')
      .map((card) => ({
        id: card.id, front: text(card.front), back: text(card.back), tag: text(card.tag, 120), pageNum: page(card.pageNum),
        repetitions: Math.max(0, number(card.repetitions)), interval: Math.max(1, number(card.interval, 1)),
        easinessFactor: Math.max(1.3, number(card.easinessFactor, 2.5)), lastReviewed: number(card.lastReviewed) || null,
        nextReviewDate: number(card.nextReviewDate), source: cleanSource(card.source),
        lastGrade: Number.isInteger(card.lastGrade) && card.lastGrade >= 0 && card.lastGrade <= 5 ? card.lastGrade : undefined,
        reviewStats: card.reviewStats ? { attempts: Math.max(0, number(card.reviewStats.attempts)),
          missed: Math.max(0, number(card.reviewStats.missed)) } : undefined
      })),
    tags: Object.fromEntries(map(study?.tags).filter(([key, item]) => validId(key) && typeof item?.label === 'string' &&
      typeof item.color === 'string' && /^#[\da-f]{3,8}$/i.test(item.color)).map(([key, item]) =>
      [key, { label: text(item.label, 80), color: item.color }]))
  };
}

function cleanSettings(settings) {
  const result = {};
  if (['theme-onlyoffice', 'theme-dark', 'theme-midnight', 'theme-sepia', 'theme-high-contrast'].includes(settings?.theme)) {
    result.theme = settings.theme;
  }
  if (settings?.autosaveInterval !== null && [0, 10, 30, 60, 300].includes(Number(settings?.autosaveInterval))) {
    result.autosaveInterval = Number(settings.autosaveInterval);
  }
  if (typeof settings?.defaultFont === 'string' && /^[\w -]{1,64}$/.test(settings.defaultFont)) result.defaultFont = settings.defaultFont;
  if (['high', 'medium', 'low'].includes(settings?.renderQuality)) result.renderQuality = settings.renderQuality;
  return result;
}

function mergeIds(local = [], incoming) {
  const seen = new Set(local.map((item) => item.id));
  return [...local, ...incoming.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  })];
}

export function weakTopics(cards) {
  const topics = new Map();
  for (const card of cards) {
    const previous = Number.isInteger(card.lastGrade) ? 1 : 0;
    const attempts = card.reviewStats?.attempts || previous;
    if (!attempts) continue;
    const missed = Math.min(attempts, card.reviewStats?.missed ?? (card.lastGrade < 3 ? previous : 0));
    const topic = card.tag?.trim() || 'General';
    const key = topic.toLocaleLowerCase();
    if (!topics.has(key)) topics.set(key, { topic, attempts: 0, missed: 0, cards: [] });
    const record = topics.get(key);
    record.attempts += attempts;
    record.missed += missed;
    if (missed) record.cards.push(card);
  }
  return [...topics.values()].filter((topic) => topic.missed > 0)
    .map((topic) => ({ ...topic, cards: topic.cards.sort((a, b) =>
      (a.lastGrade ?? 3) - (b.lastGrade ?? 3) || (b.lastReviewed || 0) - (a.lastReviewed || 0)) }))
    .sort((a, b) => b.missed / b.attempts - a.missed / a.attempts || b.missed - a.missed);
}

export class PortableWorkspace {
  constructor(app, study = globalStudyStore) {
    this.app = app;
    this.study = study;
  }

  async exportBackup() {
    await this.study.init();
    const output = JSON.stringify({ type: backupType, version: 1, exportedAt: Date.now(),
      study: cleanStudy({ ...this.study.data, flashcards: this.app.quizEngine.getAllCards() }),
      settings: cleanSettings(this.app.settings.settings) }, null, 2);
    if (new Blob([output]).size > maxBackupBytes) throw new Error('The backup exceeds 16 MB.');
    return output;
  }

  previewBackup(raw) {
    if (new Blob([raw]).size > maxBackupBytes) throw new Error('The backup exceeds 16 MB.');
    let backup;
    try { backup = JSON.parse(raw); } catch { throw new Error('This file is not a readable Docly backup.'); }
    if (backup?.type !== backupType || backup.version !== 1 || !backup.study || typeof backup.study !== 'object') {
      throw new Error('This backup format or version is unsupported.');
    }
    return { study: cleanStudy(backup.study), settings: cleanSettings(backup.settings) };
  }

  async importBackup(raw, applySettings = false) {
    const { study, settings } = this.previewBackup(raw);
    await this.study.init();
    const local = this.study.data;
    const merged = { ...local, highlights: { ...local.highlights }, readingLibrary: { ...local.readingLibrary },
      flashcards: mergeIds(this.app.quizEngine.getAllCards(), study.flashcards),
      tags: { ...study.tags, ...local.tags } };
    for (const [key, entries] of Object.entries(study.highlights)) {
      merged.highlights[key] = mergeIds(local.highlights?.[key] || [], entries);
    }
    for (const [key, entry] of Object.entries(study.readingLibrary)) {
      const old = local.readingLibrary?.[key];
      merged.readingLibrary[key] = { ...entry, ...old, bookmarks: mergeIds(old?.bookmarks || [], entry.bookmarks) };
    }
    if (window.electronAPI?.saveStudyData) {
      const result = await window.electronAPI.saveStudyData(merged);
      if (!result?.success) throw new Error(result?.error || 'Could not write the imported backup.');
    }
    this.study.data = merged;
    this.app.quizEngine.flashcards = merged.flashcards;
    if (Object.keys(study.tags).length) Object.assign(this.app.study.tags, merged.tags);
    for (const key of Object.keys(study.highlights)) this.app.study.docHighlights.delete(key);
    for (const doc of this.app.openDocuments) if (doc.type === 'pdf') await this.app.study.loadHighlightsForDocument(doc);
    this.app.revisionPanel.refreshContent();
    if (!window.electronAPI?.saveStudyData) await this.study.save();
    if (applySettings) {
      Object.assign(this.app.settings.settings, settings);
      this.app.settings.applySettings();
      await this.app.settings.saveSettings();
    }
  }

  workspaces() {
    return this.study.data.savedWorkspaces || [];
  }

  async saveWorkspace(label) {
    await this.study.init();
    const name = label.trim().slice(0, 100);
    if (!name) throw new Error('Enter a workspace name.');
    const snapshot = this.app.sessionManager.getSessionSnapshot(false);
    snapshot.documents = snapshot.documents.filter((doc) =>
      (doc.type !== 'pptx' || doc.nativeOffice) &&
      (doc.type !== 'pdf' && !doc.nativeOffice || doc.filePath || doc.pdfSnapshot || doc.officeSnapshot));
    if (!snapshot.documents.length) throw new Error('Open a document before saving a workspace.');
    if (snapshot.documents.length !== this.app.openDocuments.length) {
      throw new Error('Save unsaved presentations or large PDFs to disk before saving their workspace.');
    }
    for (const doc of snapshot.documents) {
      doc.workspacePage = this.app.readingLibrary.get(doc.fingerprint)?.pageNum || 1;
    }
    const workspaces = this.workspaces();
    if (workspaces.some((workspace) => workspace.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('A workspace already uses that name.');
    }
    const workspace = { id: crypto.randomUUID(), name, createdAt: Date.now(), snapshot };
    await this.writeWorkspaces([workspace, ...workspaces]);
    return workspace;
  }

  async writeWorkspaces(workspaces) {
    if (workspaces.length > 30 || new Blob([JSON.stringify(workspaces)]).size > 24 * 1024 * 1024) {
      throw new Error('Saved workspaces have reached their local storage limit.');
    }
    const data = { ...this.study.data, savedWorkspaces: workspaces };
    if (window.electronAPI?.saveStudyData) {
      const result = await window.electronAPI.saveStudyData(data);
      if (!result?.success) throw new Error(result?.error || 'Could not save the workspace.');
    }
    this.study.data = data;
    if (!window.electronAPI?.saveStudyData) await this.study.save();
  }

  async removeWorkspace(id) {
    await this.writeWorkspaces(this.workspaces().filter((workspace) => workspace.id !== id));
  }

  async openWorkspace(id) {
    const workspace = this.workspaces().find((item) => item.id === id);
    if (!workspace) throw new Error('This workspace is unavailable.');
    await this.app.sessionManager.restoreSession(workspace.snapshot, { preserveOrder: true });
    const doc = this.app.getActiveDocument();
    if (doc?.workspacePage && doc.type === 'pdf') this.app.restoreWorkspacePage(doc);
  }
}
