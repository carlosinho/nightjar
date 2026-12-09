import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "./csv";

describe("csv", () => {
  it("quotes only fields that need it and writes null as empty", () => {
    expect(toCsv([["a", 1, null, "b,c", 'say "hi"', "two\nlines"]])).toBe(
      'a,1,,"b,c","say ""hi""","two\nlines"\r\n',
    );
  });

  it("round-trips awkward values", () => {
    const rows = [
      ["type", "title"],
      ["movie", 'Crouching "Tiger", Hidden Dragon'],
      ["movie", "Line\r\nbreak"],
      ["show", ""],
    ];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });

  it("accepts LF endings, a byte-order mark, a missing final newline and blank lines", () => {
    expect(parseCsv("﻿a,b\n\n1,2\n3,")).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", ""],
    ]);
  });

  it("rejects an unterminated quote", () => {
    expect(() => parseCsv('a,"b\n')).toThrow("Unterminated");
  });
});
