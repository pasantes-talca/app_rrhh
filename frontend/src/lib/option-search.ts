/** Search visible labels without changing their IDs, accents or stored values. */
export function matchesOptionSearch(label: string, query: string): boolean {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
  const value = normalize(label);
  return normalize(query).trim().split(/\s+/).every(word => value.includes(word));
}
