import { describe, expect, it, vi } from "vitest";

vi.mock("@/plugins/store", () => ({ store: { isTouchscreen: false } }));

import { keepOpenOnToastClick } from "./dialog_focus";

function outsideEvent(target: Element): Event {
  const event = new Event("interact-outside", { cancelable: true });
  Object.defineProperty(event, "target", { value: target });
  return event;
}

describe("keepOpenOnToastClick", () => {
  it("keeps the dialog open for a click on a toast button", () => {
    const toaster = document.createElement("ol");
    toaster.setAttribute("data-sonner-toaster", "");
    const button = document.createElement("button");
    toaster.append(button);
    const event = outsideEvent(button);
    keepOpenOnToastClick(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("lets a click elsewhere close the dialog", () => {
    const event = outsideEvent(document.createElement("div"));
    keepOpenOnToastClick(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
