// Object pages for which the History timeline has an object-version reader.
const historyTypes = new Set([
  'analytic',
  'asset',
  'campaign',
  'collection',
  'data-component',
  'data-source',
  'detection-strategy',
  'group',
  'matrix',
  'mitigation',
  'software',
  'tactic',
  'technique',
]);

export function objectLocation(url: string) {
  const parts = url.split(/[?#]/, 1)[0].split('/');
  const inspection = parts[1] === 'library' && parts[2] === 'inspect';
  return {
    inspection,
    type: parts[inspection ? 3 : 1],
    id: parts[inspection ? 4 : 2],
  };
}

export function supportsObjectHistory(url: string): boolean {
  const { type, id } = objectLocation(url);
  return historyTypes.has(type) && !!id && id !== 'new' && id.includes('--');
}
