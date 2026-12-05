/**
 * The two Web APIs `records.ts` uses, present in browsers and in Node ≥ 19 alike. `core` compiles with neither the
 * DOM nor Node's types (it runs in both), so only these are declared.
 */
declare class TextEncoder {
  encode(input?: string): Uint8Array;
}

declare const crypto: {
  readonly subtle: {
    digest(algorithm: "SHA-256", data: Uint8Array): Promise<ArrayBuffer>;
  };
};
