/** Who is signed in. Not a secret: the session itself is stored apart. */
export type RememberedAccount = {
  id: string;
  email: string;
  /** The language the account was last told, for its emails. */
  language?: string;
};

export type SessionStorage = {
  /** False in an older app build without the native module: no accounts there. */
  available: boolean;
  /** Web: whether to stay signed in after the tab closes is asked when signing in. */
  asksToStay: boolean;
  setStay: (stay: boolean) => void;
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
  /** Read synchronously, so the first frame knows. */
  remembered: () => RememberedAccount | null;
  remember: (account: RememberedAccount | null) => void;
};
