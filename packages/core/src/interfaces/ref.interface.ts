export interface Ref<T> {
  readonly current: T | null;
  set: (el: T | null) => void;
}
