import assert from "node:assert/strict";

export async function collectCategoryPhotos({ page, context, first, second, listName }) {
  const dialog = page.getByRole("dialog");
  const cdp = await context.newCDPSession(page);
  async function hold(photo) {
    await photo.scrollIntoViewIfNeeded();
    await photo.locator("img").evaluate((image) => image.decode());
    const point = await photo.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const x = Math.round(rect.left + rect.width / 2);
      const y = Math.round(rect.top + rect.height / 2);
      return node.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
    });
    assert.ok(point, "the hold must reach the active photo, not another control");
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    try {
      await dialog.getByRole("heading", { name: "Organize photo", exact: true }).waitFor();
      await dialog.getByTestId("collection-held-photo-preview").waitFor();
    } finally {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
  }
  const done = dialog.getByRole("button", { name: "Done organizing", exact: true });
  try {
    await hold(first);
    await dialog.getByRole("button", { name: "New list for this photo", exact: true }).tap();
    await dialog.getByRole("textbox", { name: "Name for the new private list", exact: true }).fill(listName);
    await dialog.getByRole("button", { name: "Create list and add photo", exact: true }).tap();
    await dialog.getByRole("button", { name: "Remove from list: " + listName, exact: true }).waitFor();
    await done.tap();
    await dialog.waitFor({ state: "hidden" });
    await hold(second);
    await dialog.getByRole("button", { name: "Add to list: " + listName, exact: true }).tap();
    await dialog.getByRole("button", { name: "Remove from list: " + listName, exact: true }).waitFor();
    await done.tap();
    await dialog.waitFor({ state: "hidden" });
  } finally {
    await cdp.detach();
  }
}

export async function openCategoryCollection({ page, origin, listName }) {
  await page.goto(origin + "/profile");
  await page.getByRole("tab", { name: "Collections", exact: true }).press("Enter");
  await page.getByRole("button", { name: "Open private list: " + listName, exact: true }).press("Enter");
}
