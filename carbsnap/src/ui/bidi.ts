/** Keeps a numeric range like "54–73" in left-to-right order inside Hebrew text. */
export const ltr = (s: string) => `\u2066${s}\u2069`;
