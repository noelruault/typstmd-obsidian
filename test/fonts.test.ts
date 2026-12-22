import { beforeEach, expect, jest, mock, test } from "bun:test";

const requestUrl = mock((_url: string): Promise<{ arrayBuffer: ArrayBuffer }> => Promise.reject(new Error("not stubbed")));
void mock.module("obsidian", () => ({ requestUrl }));
Object.assign(globalThis, { window: globalThis });

const { downloadFonts } = await import("../src/fonts");

beforeEach(() => {
  console.warn = mock();
});

test("a font that cannot be downloaded is left out and the others are kept", async () => {
  requestUrl.mockImplementation((url) =>
    url.endsWith("good.ttf")
      ? Promise.resolve({ arrayBuffer: new Uint8Array([1, 2, 3]).buffer })
      : Promise.reject(new Error("Request failed, status 404")),
  );
  const fonts = await downloadFonts(["https://fonts.example/missing.ttf", "https://fonts.example/good.ttf"]);
  expect(fonts).toEqual([new Uint8Array([1, 2, 3])]);
  expect(console.warn).toHaveBeenCalledTimes(1);
});

test("a host that never answers does not hold up the export", async () => {
  jest.useFakeTimers();
  try {
    requestUrl.mockImplementation(() => new Promise(() => {}));
    const fonts = downloadFonts(["https://fonts.example/silent.ttf"]);
    jest.advanceTimersByTime(30_000);
    expect(await fonts).toEqual([]);
  } finally {
    jest.useRealTimers();
  }
});
