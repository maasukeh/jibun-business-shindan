// 型チェック専用の簡易型定義（この作業環境に next / @types/react が無いため）。
// 本番ビルドでは npm install される本物の型定義が使われる。
declare module "react" {
  export type ReactNode = any;
  export type CSSProperties = Record<string, string | number>;
  export type SetStateAction<S> = S | ((prev: S) => S);
  export type Dispatch<A> = (value: A) => void;
  export interface RefObject<T> { current: T }
  export interface MutableRefObject<T> { current: T }
  export function useState<S>(initial: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
  export function useEffect(fn: () => void | (() => void), deps?: unknown[]): void;
  export function useMemo<T>(fn: () => T, deps: unknown[]): T;
  export function useCallback<T extends (...a: any[]) => any>(fn: T, deps: unknown[]): T;
  export function useRef<T>(initial: T): MutableRefObject<T>;
  export function useRef<T>(initial: T | null): RefObject<T | null>;
  export function useId(): string;
  export function cache<T extends (...a: any[]) => any>(fn: T): T;
}
declare module "react-dom/client" {
  export function createRoot(el: Element): { render(node: any): void };
}
declare namespace JSX {
  interface Element {}
  interface IntrinsicElements { [name: string]: any }
  interface IntrinsicAttributes { key?: string | number | null }
  interface ElementChildrenAttribute { children: {} }
}
declare module "server-only" {}
declare module "next" {
  export type Metadata = Record<string, any>;
  export type Viewport = Record<string, any>;
  export interface NextConfig { [k: string]: any; headers?: () => Promise<any[]> }
  export namespace MetadataRoute { type Robots = { rules: any } }
}
declare module "next/server" {
  export class NextResponse extends Response {
    static redirect(url: URL | string, status?: number): NextResponse;
  }
}
declare module "next/headers" {
  interface CookieStore {
    get(name: string): { value: string } | undefined;
    set(name: string, value: string, opts?: Record<string, unknown>): void;
    delete(name: string): void;
  }
  export function cookies(): Promise<CookieStore>;
}
declare module "next/navigation" {
  export function redirect(url: string): never;
  export function notFound(): never;
  export function usePathname(): string;
  export function useRouter(): { refresh(): void; push(u: string): void };
}
declare module "next/link" {
  const Link: (props: { href: string; children?: any; [k: string]: any }) => any;
  export default Link;
}
declare module "*.css";
