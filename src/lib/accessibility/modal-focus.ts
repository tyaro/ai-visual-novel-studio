export interface ModalFocusOptions {
  initialFocus?: string;
  onEscape?: () => void;
  restoreFocus?: boolean;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

export function resolveModalFocusLoopTarget(
  currentIndex: number,
  focusableCount: number,
  shiftKey: boolean,
): number | null {
  if (focusableCount <= 0) return null;
  if (shiftKey && currentIndex <= 0) return focusableCount - 1;
  if (!shiftKey && (currentIndex < 0 || currentIndex >= focusableCount - 1)) {
    return 0;
  }
  return null;
}

function isDisabled(element: HTMLElement): boolean {
  return "disabled" in element && Boolean(
    (element as HTMLButtonElement | HTMLInputElement | HTMLSelectElement)
      .disabled,
  );
}

function isVisible(element: HTMLElement): boolean {
  const style = window.getComputedStyle(element);
  return (
    !element.hidden &&
    element.getAttribute("aria-hidden") !== "true" &&
    style.display !== "none" &&
    style.visibility !== "hidden" &&
    element.getClientRects().length > 0
  );
}

function focusableElements(node: HTMLElement): HTMLElement[] {
  return Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
    .filter((element) => !isDisabled(element) && isVisible(element));
}

function initialFocusTarget(
  node: HTMLElement,
  options: ModalFocusOptions,
): HTMLElement {
  const requested = node.querySelector<HTMLElement>(
    options.initialFocus ?? "[data-modal-initial-focus]",
  );
  if (requested && !isDisabled(requested) && isVisible(requested)) {
    return requested;
  }
  return focusableElements(node)[0] ?? node;
}

export function modalFocus(
  node: HTMLElement,
  initialOptions: ModalFocusOptions = {},
): {
  update: (options: ModalFocusOptions) => void;
  destroy: () => void;
} {
  let options = initialOptions;
  let active = true;
  const returnFocus =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

  if (!node.hasAttribute("tabindex")) node.tabIndex = -1;

  function focusInitial(): void {
    if (!active) return;
    initialFocusTarget(node, options).focus();
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented) return;
    if (event.key === "Escape" && options.onEscape) {
      event.preventDefault();
      event.stopPropagation();
      options.onEscape();
      return;
    }
    if (event.key !== "Tab") return;

    const focusable = focusableElements(node);
    if (focusable.length === 0) {
      event.preventDefault();
      node.focus();
      return;
    }

    const currentIndex = focusable.indexOf(
      document.activeElement as HTMLElement,
    );
    const targetIndex = resolveModalFocusLoopTarget(
      currentIndex,
      focusable.length,
      event.shiftKey,
    );
    if (targetIndex === null) return;
    event.preventDefault();
    focusable[targetIndex]?.focus();
  }

  function handleFocusIn(event: FocusEvent): void {
    if (!active || node.contains(event.target as Node)) return;
    focusInitial();
  }

  node.addEventListener("keydown", handleKeydown);
  document.addEventListener("focusin", handleFocusIn, true);
  queueMicrotask(focusInitial);

  return {
    update(nextOptions) {
      options = nextOptions;
    },
    destroy() {
      active = false;
      node.removeEventListener("keydown", handleKeydown);
      document.removeEventListener("focusin", handleFocusIn, true);
      if (options.restoreFocus === false) return;
      queueMicrotask(() => {
        if (
          returnFocus?.isConnected &&
          !isDisabled(returnFocus) &&
          isVisible(returnFocus)
        ) {
          returnFocus.focus();
        }
      });
    },
  };
}
