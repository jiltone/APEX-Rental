/** Reads a typed number. Anything else becomes NaN, which the business rules reject. */
export const toNumber = (text: string): number => (/^\d+(\.\d+)?$/.test(text.trim()) ? Number(text) : NaN);
