import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Box, Typography, ArrowBackIcon, resolveSx } from "./Primitives";

describe("resolveSx", () => {
  it("converts spacing shorthands using an 8px scale for numbers", () => {
    expect(
      resolveSx({
        p: 1,
        px: 2,
        py: 0.5,
        pt: 1.5,
        pb: 0.25,
        pl: 2.5,
        pr: 0.75,
        m: 0,
        mx: 1,
        my: 0.75,
        mt: 2,
        mb: 1.25,
        ml: 0.5,
        mr: 3,
        gap: 0.75,
        rowGap: 1,
        columnGap: 2,
      })
    ).toEqual({
      padding: "8px",
      paddingLeft: "20px",
      paddingRight: "6px",
      paddingTop: "12px",
      paddingBottom: "2px",
      margin: 0,
      marginLeft: "4px",
      marginRight: "24px",
      marginTop: "16px",
      marginBottom: "10px",
      gap: "6px",
      rowGap: "8px",
      columnGap: "16px",
    });
  });

  it("passes string spacing values and standard CSS properties through", () => {
    expect(
      resolveSx({
        p: "4px 8px",
        mx: "auto",
        bgcolor: "#1a1040",
        display: "flex",
        opacity: 0.8,
      })
    ).toEqual({
      padding: "4px 8px",
      marginLeft: "auto",
      marginRight: "auto",
      backgroundColor: "#1a1040",
      display: "flex",
      opacity: 0.8,
    });
  });

  it("supports array and conditional sx objects and skips pseudo/at-rule and nested object values", () => {
    const active = true;
    const disabled = false;
    expect(
      resolveSx([
        { p: 1, color: "white", "&:hover": { opacity: 1 }, "@keyframes x": {}, nested: { foo: 1 } },
        disabled && { opacity: 0.3 },
        active && { p: 2, opacity: 0.9 },
        null,
        undefined,
      ])
    ).toEqual({
      padding: "16px",
      color: "white",
      opacity: 0.9,
    });
  });

  it("returns undefined for empty or nullish sx", () => {
    expect(resolveSx(null)).toBeUndefined();
    expect(resolveSx(undefined)).toBeUndefined();
    expect(resolveSx({})).toBeUndefined();
  });
});

describe("Box and Typography", () => {
  it("supports polymorphic component rendering", () => {
    expect(renderToStaticMarkup(<Box>hello</Box>)).toBe("<div>hello</div>");
    expect(renderToStaticMarkup(<Box component="main">m</Box>)).toBe("<main>m</main>");
    expect(renderToStaticMarkup(<Box component="nav" aria-label="Nav">n</Box>)).toBe(
      '<nav aria-label="Nav">n</nav>'
    );
    expect(renderToStaticMarkup(<Box component="button" type="button">b</Box>)).toBe(
      '<button type="button">b</button>'
    );

    const pHtml = renderToStaticMarkup(<Typography>text</Typography>);
    expect(pHtml).toMatch(/^<p style="[^"]*margin:0[^"]*">text<\/p>$/);

    const h2Html = renderToStaticMarkup(<Typography component="h2">Heading</Typography>);
    expect(h2Html).toMatch(/^<h2 style="[^"]*">Heading<\/h2>$/);

    const spanHtml = renderToStaticMarkup(<Typography component="span">Inline</Typography>);
    expect(spanHtml).toMatch(/^<span style="[^"]*">Inline<\/span>$/);

    const labelHtml = renderToStaticMarkup(
      <Typography component="label" htmlFor="field-1">Label</Typography>
    );
    expect(labelHtml).toMatch(/^<label\b[^>]*>Label<\/label>$/);
    expect(labelHtml).toContain('for="field-1"');
  });

  it("merges sx and style props with style taking precedence", () => {
    const html = renderToStaticMarkup(
      <Box sx={{ p: 1, opacity: 0.5 }} style={{ opacity: 0.9 }}>
        merged
      </Box>
    );
    expect(html).toContain("padding:8px");
    expect(html).toContain("opacity:0.9");
  });

  it("forwards refs via React.forwardRef", () => {
    const forwardRefSymbol = Symbol.for("react.forward_ref");
    expect(Box.$$typeof).toBe(forwardRefSymbol);
    expect(Typography.$$typeof).toBe(forwardRefSymbol);
    expect(ArrowBackIcon.$$typeof).toBe(forwardRefSymbol);

    const ref = React.createRef();
    const boxEl = Box.render({ component: "section", sx: { p: 1 }, children: "x" }, ref);
    expect(boxEl.type).toBe("section");
    expect(boxEl.ref).toBe(ref);

    const typoEl = Typography.render({ component: "h2", children: "t" }, ref);
    expect(typoEl.type).toBe("h2");
    expect(typoEl.ref).toBe(ref);

    const iconEl = ArrowBackIcon.render({ sx: { fontSize: 14 } }, ref);
    expect(iconEl.type).toBe("svg");
    expect(iconEl.ref).toBe(ref);
  });
});

describe("ArrowBackIcon", () => {
  it("renders an accessible 1-path SVG icon with sx styling", () => {
    const html = renderToStaticMarkup(<ArrowBackIcon sx={{ fontSize: 14 }} />);
    expect(html).toContain("<svg");
    expect(html).toContain('viewBox="0 0 24 24"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("font-size:14px");
    expect(html).toContain("<path");
  });
});

describe("Codebase migration guard", () => {
  function collectSourceFiles(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        out.push(...collectSourceFiles(full));
      } else if (entry.name.endsWith(".js") && !entry.name.endsWith(".test.js")) {
        out.push(full);
      }
    }
    return out;
  }

  it("has zero @mui/@emotion imports and zero sx pseudo-selectors or @keyframes in JS sources", () => {
    const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    const files = collectSourceFiles(srcRoot);
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      expect(content, `${file} still imports MUI or Emotion`).not.toMatch(/from\s+["']@(?:mui|emotion)\//);
      expect(content, `${file} still has sx pseudo-selector`).not.toMatch(/["']&:/);
      expect(content, `${file} still has sx @keyframes`).not.toMatch(/["']@keyframes\b/);
    }
  });
});
