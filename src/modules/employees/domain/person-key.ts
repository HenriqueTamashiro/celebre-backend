/** Para comparar nomes: " María  Silva " e "maria silva" viram "maria silva". */
export function personKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '') // \p{M} = acentos separados pelo NFD
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
