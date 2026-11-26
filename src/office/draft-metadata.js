export const draftPart = 'docly/draft.xml';
export const draftNamespace = 'urn:docly:editable-draft:1';

export async function draftDigest(parts) {
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
