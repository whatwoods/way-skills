export function initStore(): Promise<void>;
export function getItem(key: string): string | null;
export function setItem(key: string, value: string): void;
export function flushStore(): Promise<void>;
export function onUnsaved(cb: () => void): void;
/** 9462 表示 9.46.2；读不到是 null（不当成老版本） */
export function clientVersion(): Promise<number | null>;
export function atLeast(v: number | null, min: number): boolean;
export function storeMode(): 'platform' | 'browser' | 'memory';
