import { describe, expect, test } from "bun:test";
import { extractTemplate, fixRequest, STARTER_TEMPLATE, templateFileName, templatePrompt } from "../src/ai";

describe("extractTemplate", () => {
  const cases: [name: string, reply: string, template: string][] = [
    ["bare template", "\n#let conf(doc) = doc\n", "#let conf(doc) = doc"],
    ["one block with prose around it", "Here it is:\n\n```typst\n#let a = 1\n#a\n```\nEnjoy!", "#let a = 1\n#a"],
    ["the longest of several blocks", "```yaml\ntitle: x\n```\n```typ\n#let conf(doc) = doc\n```", "#let conf(doc) = doc"],
    ["a longer fence around a template that contains a fence", "````typst\n#let a = 1\n```js\nx\n```\n#a\n````", "#let a = 1\n```js\nx\n```\n#a"],
    ["Windows line endings", "```typst\r\n#a\r\n#b\r\n```\r\n", "#a\n#b"],
    ["nothing", "  \n", ""],
  ];
  test.each(cases)("%s", (_name, reply, template) => {
    expect(extractTemplate(reply)).toBe(template);
  });

  test("finds the template inside a fix request pasted back unchanged", () => {
    expect(extractTemplate(fixRequest(STARTER_TEMPLATE, "error"))).toBe(STARTER_TEMPLATE);
  });
});

test("templateFileName keeps a name inside the template folder", () => {
  expect(templateFileName("../../Client: A/B.typ")).toBe("Client A B");
  expect(templateFileName(" Invoice ")).toBe("Invoice");
  expect(templateFileName("..")).toBe("");
});

test("the prompt names the folder and the fonts that load", () => {
  const prompt = templatePrompt("My templates");
  expect(prompt).toContain("`My templates/<name>.typ`");
  expect(prompt).toContain("Libertinus Serif, DejaVu Sans Mono, New Computer Modern, Arimo, Barlow, Montserrat");
  expect(prompt).toContain(STARTER_TEMPLATE);
});
