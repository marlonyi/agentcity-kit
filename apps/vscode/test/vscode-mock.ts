/** Minimal stand-in for the `vscode` module used by the pure-logic tests. */
export const l10n = {
  t(message: string, ...args: Array<string | number>): string {
    return message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)] ?? ''));
  },
};

export class Uri {
  constructor(readonly scheme: string, readonly path: string, readonly query: string) {}
  static from(c: { scheme: string; path?: string; query?: string }): Uri {
    return new Uri(c.scheme, c.path ?? '', c.query ?? '');
  }
  toString(): string {
    return `${this.scheme}:${this.path}${this.query ? `?${this.query}` : ''}`;
  }
}

export class EventEmitter<T> {
  private ls: Array<(e: T) => void> = [];
  event = (l: (e: T) => void) => {
    this.ls.push(l);
    return { dispose: () => undefined };
  };
  fire(e: T): void {
    this.ls.forEach((l) => l(e));
  }
  dispose(): void {
    this.ls = [];
  }
}

export class MarkdownString {
  constructor(readonly value = '') {}
}
