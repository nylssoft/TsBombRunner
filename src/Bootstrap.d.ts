declare module "bootstrap/js/dist/modal" {
    export default class Modal {
        static getOrCreateInstance(element: HTMLElement): Modal;
        show(): void;
    }
}
