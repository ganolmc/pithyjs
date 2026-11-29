declare module "*.pithy" {
  export const PithyComponent: () => {
    el: HTMLElement | DocumentFragment;
    destroy?: () => void;
  };
}
