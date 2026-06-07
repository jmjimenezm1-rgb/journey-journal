export const RELEVANCE_VALUES = [
  "imprescindible",
  "muy_interesante",
  "interesante",
  "recomendable",
  "otros",
] as const;

export type Relevance = (typeof RELEVANCE_VALUES)[number];

export const RELEVANCE_LABEL: Record<Relevance, string> = {
  imprescindible: "Imprescindibles",
  muy_interesante: "Muy interesantes",
  interesante: "Interesantes",
  recomendable: "No tan conocidos pero recomendables",
  otros: "Otros",
};

export const RELEVANCE_LABEL_SINGULAR: Record<Relevance, string> = {
  imprescindible: "Imprescindible",
  muy_interesante: "Muy interesante",
  interesante: "Interesante",
  recomendable: "Recomendable",
  otros: "Otros",
};

export const RELEVANCE_ORDER: Record<Relevance, number> = {
  imprescindible: 0,
  muy_interesante: 1,
  interesante: 2,
  recomendable: 3,
  otros: 4,
};

export function groupByRelevance<T extends { relevance?: Relevance | string | null }>(
  items: T[],
): { key: Relevance; label: string; items: T[] }[] {
  const buckets = new Map<Relevance, T[]>();
  for (const v of RELEVANCE_VALUES) buckets.set(v, []);
  for (const it of items) {
    const k = (RELEVANCE_VALUES as readonly string[]).includes(it.relevance as string)
      ? (it.relevance as Relevance)
      : "otros";
    buckets.get(k)!.push(it);
  }
  return RELEVANCE_VALUES
    .map((k) => ({ key: k, label: RELEVANCE_LABEL[k], items: buckets.get(k)! }))
    .filter((g) => g.items.length > 0);
}