export interface RefSignal<T extends HTMLElement = HTMLElement> {
  (): T | null;
  set: (el: T | null) => void;
  current: T | null;
}
