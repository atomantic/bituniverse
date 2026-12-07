import React from "react";
import { Box, Typography } from "@mui/material";
import { useNavigate } from "react-router-dom";
// Use the ESM subpath so Vite 8 / Rolldown (with `"type": "module"`) doesn't
// wrap the CommonJS `__esModule` default export as an object.
import ArrowBackIcon from "@mui/icons-material/esm/ArrowBack";

export default function BreadcrumbNav({ items }) {
  const navigate = useNavigate();

  if (!items || items.length === 0) return null;

  return (
    <Box
      component="nav"
      aria-label="Breadcrumb"
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.75,
        color: "var(--theme-secondary)",
      }}
    >
      {items.map((item, index) => (
        <React.Fragment key={item.label}>
          {index > 0 && (
            <Typography
              component="span"
              aria-hidden="true"
              sx={{ color: "var(--theme-accent)", fontSize: "0.7rem", opacity: 0.4 }}
            >
              /
            </Typography>
          )}
          {index === items.length - 1 ? (
            <Typography component="span" aria-current="page" sx={{ fontSize: "0.7rem" }}>
              {item.label}
            </Typography>
          ) : (
            <Box
              component="button"
              type="button"
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.5,
                cursor: "pointer",
                opacity: 0.7,
                background: "none",
                border: "none",
                padding: 0,
                color: "inherit",
                font: "inherit",
                borderRadius: "2px",
                "&:hover": { opacity: 1, color: "var(--theme-accent)" },
                "&:focus-visible": {
                  outline: "1px solid var(--theme-secondary)",
                  outlineOffset: "2px",
                  opacity: 1,
                },
              }}
              onClick={() => navigate(item.path)}
            >
              {index === 0 && <ArrowBackIcon aria-hidden="true" sx={{ fontSize: 14 }} />}
              <Typography component="span" sx={{ fontSize: "0.7rem" }}>
                {item.label}
              </Typography>
            </Box>
          )}
        </React.Fragment>
      ))}
    </Box>
  );
}
