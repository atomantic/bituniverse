import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import BreadcrumbNav from "./BreadcrumbNav";

describe("BreadcrumbNav", () => {
  it("returns empty markup when items is empty or missing", () => {
    expect(
      renderToStaticMarkup(
        <StaticRouter location="/">
          <BreadcrumbNav items={[]} />
        </StaticRouter>
      )
    ).toBe("");
    expect(
      renderToStaticMarkup(
        <StaticRouter location="/">
          <BreadcrumbNav />
        </StaticRouter>
      )
    ).toBe("");
  });

  it("renders the ArrowBack icon and breadcrumb items for multi-level paths", () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/galaxy/0">
        <BreadcrumbNav
          items={[
            { label: "Universe", path: "/" },
            { label: "Galaxy 0", path: "/galaxy/0" },
          ]}
        />
      </StaticRouter>
    );

    expect(html).toContain("<svg");
    expect(html).toContain("Universe");
    expect(html).toContain("Galaxy 0");
  });
});
