import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { CssBaseline, ThemeProvider, createTheme, alpha } from "@mui/material";
import App from "./App";

const LG_RED = "#A50034";
const LG_RED_DARK = "#7D0028";
const LG_RED_LIGHT = "#CC003F";

const theme = createTheme({
  palette: {
    mode: "dark",
    primary: { main: LG_RED, dark: LG_RED_DARK, light: LG_RED_LIGHT, contrastText: "#fff" },
    secondary: { main: "#E8E8E8", contrastText: "#0A0A0A" },
    background: { default: "#0D0D0D", paper: "#161616" },
    text: { primary: "#F0F0F0", secondary: "#9CA3AF" },
    divider: "rgba(255,255,255,0.08)",
    error: { main: "#FF4D4D" },
    success: { main: "#22C55E" },
    warning: { main: "#F59E0B" },
  },
  typography: {
    fontFamily: "'Inter', 'Noto Sans KR', sans-serif",
    h4: { fontWeight: 700, letterSpacing: "-0.02em" },
    h5: { fontWeight: 700, letterSpacing: "-0.02em" },
    h6: { fontWeight: 600, letterSpacing: "-0.01em" },
    subtitle1: { fontWeight: 600 },
    body2: { color: "#9CA3AF" },
  },
  shape: { borderRadius: 10 },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { background: "#0D0D0D" },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: "none",
          border: "1px solid rgba(255,255,255,0.06)",
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: "none",
          fontWeight: 600,
          borderRadius: 8,
          transition: "all 0.2s ease",
        },
        containedPrimary: {
          background: `linear-gradient(135deg, ${LG_RED} 0%, ${LG_RED_DARK} 100%)`,
          boxShadow: `0 4px 14px ${alpha(LG_RED, 0.4)}`,
          "&:hover": {
            background: `linear-gradient(135deg, ${LG_RED_LIGHT} 0%, ${LG_RED} 100%)`,
            boxShadow: `0 6px 20px ${alpha(LG_RED, 0.5)}`,
            transform: "translateY(-1px)",
          },
          "&.Mui-disabled": {
            background: "rgba(255,255,255,0.06)",
            color: "rgba(255,255,255,0.25)",
            boxShadow: "none",
            cursor: "not-allowed",
            pointerEvents: "auto",
          },
        },
        outlinedPrimary: {
          borderColor: alpha(LG_RED, 0.5),
          "&:hover": {
            borderColor: LG_RED,
            background: alpha(LG_RED, 0.08),
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: { fontWeight: 500, fontSize: "0.75rem" },
        colorSuccess: { background: alpha("#22C55E", 0.15), color: "#22C55E", border: `1px solid ${alpha("#22C55E", 0.3)}` },
        colorError: { background: alpha("#FF4D4D", 0.15), color: "#FF4D4D", border: `1px solid ${alpha("#FF4D4D", 0.3)}` },
        colorPrimary: { background: alpha(LG_RED, 0.15), color: LG_RED_LIGHT, border: `1px solid ${alpha(LG_RED, 0.3)}` },
      },
    },
    MuiTextField: {
      styleOverrides: {
        root: {
          "& .MuiOutlinedInput-root": {
            borderRadius: 8,
            "& fieldset": { borderColor: "rgba(255,255,255,0.1)" },
            "&:hover fieldset": { borderColor: "rgba(255,255,255,0.25)" },
            "&.Mui-focused fieldset": { borderColor: LG_RED },
          },
        },
      },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: { borderRadius: 4, backgroundColor: "rgba(255,255,255,0.08)" },
        bar: {
          borderRadius: 4,
          background: `linear-gradient(90deg, ${LG_RED_DARK}, ${LG_RED_LIGHT})`,
        },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: { borderRadius: 8 },
      },
    },
    MuiSwitch: {
      styleOverrides: {
        switchBase: {
          "&.Mui-checked": { color: LG_RED_LIGHT },
          "&.Mui-checked + .MuiSwitch-track": { backgroundColor: LG_RED },
        },
      },
    },
    MuiTableHead: {
      styleOverrides: {
        root: {
          "& .MuiTableCell-root": {
            background: "rgba(255,255,255,0.03)",
            fontWeight: 600,
            fontSize: "0.75rem",
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            color: "#6B7280",
            borderBottom: "1px solid rgba(255,255,255,0.08)",
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderBottom: "1px solid rgba(255,255,255,0.05)" },
      },
    },
  },
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ThemeProvider>
  </React.StrictMode>
);
