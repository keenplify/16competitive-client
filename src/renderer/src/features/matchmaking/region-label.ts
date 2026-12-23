/** A region's name as shown to players, from its identifier. */
export const regionLabel = (region: string): string => {
  if (region === 'sea') return 'SEA'
  if (region === 'sa') return 'South America'
  return region
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}
