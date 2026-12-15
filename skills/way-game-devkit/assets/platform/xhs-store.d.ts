/** ahead：临时进度比原档靠前才返回 true；不传就原档优先 */
export type Ahead = (key: string, temp: string, main: string) => boolean;
export function initStore(opts?: { ahead?: Ahead }): Promise<void>;
export function getItem(key: string): string | null;
export function setItem(key: string, value: string): void;
export function flushStore(): Promise<void>;
export function onUnsaved(cb: () => void): void;
/** 9462 表示 9.46.2；读不到是 null（不当成老版本） */
export function clientVersion(): Promise<number | null>;
export function atLeast(v: number | null, min: number): boolean;
/** 这一场读不出、改写到临时键的键 */
export function unreadKeys(): string[];
/** 挑选时落选的那份，没有是 null */
export function lostItem(key: string): string | null;
export function storeMode(): 'platform' | 'browser' | 'memory';
