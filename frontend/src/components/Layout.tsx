import { ReactNode } from "react";
import {
  Box,
  Drawer,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Typography,
  alpha,
} from "@mui/material";
import PlayCircleIcon from "@mui/icons-material/PlayCircle";
import HistoryIcon from "@mui/icons-material/History";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import { Link, useLocation } from "react-router-dom";

const DRAWER_WIDTH = 248;
const LG_RED = "#A50034";

const NAV = [
  { to: "/tasks", label: "작업 실행", icon: <PlayCircleIcon />, desc: "Task Runner" },
  { to: "/history", label: "실행 이력", icon: <HistoryIcon />, desc: "History" },
];

function LgCnsLogo() {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
      {/* LG circle mark (simplified SVG) */}
      <Box
        component="svg"
        viewBox="0 0 44 44"
        sx={{ width: 44, height: 44, flexShrink: 0 }}
      >
        <defs>
          <radialGradient id="lg-grad" cx="35%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#CC003F" />
            <stop offset="100%" stopColor="#7D0028" />
          </radialGradient>
        </defs>
        <circle cx="22" cy="22" r="22" fill="url(#lg-grad)" />
        {/* Outer ring highlight */}
        <circle cx="22" cy="22" r="21" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1" />
        {/* L shape */}
        <path d="M10 12 L10 32 L20 32 L20 28 L14 28 L14 12 Z" fill="white" />
        {/* G shape */}
        <path d="M24 12 C24 12 34 12 34 22 C34 32 24 32 24 32 C24 32 17 32 17 25 L21 25 C21 28 24 28.5 26 28 C30 27 30.5 23 30 22 C30 18 27.5 16 24 16 Z" fill="white" />
        <rect x="26" y="20" width="8" height="4" fill="white" rx="0.5" />
      </Box>
      <Box>
        <Typography
          sx={{
            fontSize: 16,
            fontWeight: 800,
            color: "#fff",
            letterSpacing: "0.06em",
            lineHeight: 1,
          }}
        >
          LG CNS
        </Typography>
        <Typography
          sx={{
            fontSize: 9.5,
            fontWeight: 500,
            color: "rgba(255,255,255,0.45)",
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            lineHeight: 1.4,
          }}
        >
          Computer Use Agent
        </Typography>
      </Box>
    </Box>
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  const location = useLocation();

  return (
    <Box sx={{ display: "flex", height: "100vh", overflow: "hidden" }}>
      {/* Sidebar */}
      <Drawer
        variant="permanent"
        sx={{
          width: DRAWER_WIDTH,
          flexShrink: 0,
          "& .MuiDrawer-paper": {
            width: DRAWER_WIDTH,
            boxSizing: "border-box",
            background: "#0A0A0A",
            borderRight: "1px solid rgba(255,255,255,0.06)",
            display: "flex",
            flexDirection: "column",
          },
        }}
      >
        {/* Logo area */}
        <Box
          sx={{
            px: 2.5,
            py: 2.5,
            borderBottom: "1px solid rgba(255,255,255,0.06)",
            background: "linear-gradient(180deg, rgba(165,0,52,0.08) 0%, transparent 100%)",
          }}
        >
          <LgCnsLogo />
        </Box>

        {/* Nav label */}
        <Box sx={{ px: 2.5, pt: 2.5, pb: 1 }}>
          <Typography
            sx={{
              fontSize: 10,
              fontWeight: 600,
              color: "rgba(255,255,255,0.25)",
              letterSpacing: "0.14em",
              textTransform: "uppercase",
            }}
          >
            Menu
          </Typography>
        </Box>

        {/* Nav items */}
        <List sx={{ px: 1.5, flex: 1 }} disablePadding>
          {NAV.map((item) => {
            const active =
              location.pathname === item.to ||
              location.pathname.startsWith(item.to + "/");
            return (
              <ListItemButton
                key={item.to}
                component={Link}
                to={item.to}
                sx={{
                  borderRadius: "8px",
                  mb: 0.5,
                  px: 1.5,
                  py: 1.25,
                  position: "relative",
                  transition: "all 0.18s ease",
                  background: active ? alpha(LG_RED, 0.12) : "transparent",
                  "&::before": active
                    ? {
                        content: '""',
                        position: "absolute",
                        left: 0,
                        top: "20%",
                        bottom: "20%",
                        width: 3,
                        borderRadius: "0 3px 3px 0",
                        background: LG_RED,
                      }
                    : {},
                  "&:hover": {
                    background: active
                      ? alpha(LG_RED, 0.18)
                      : "rgba(255,255,255,0.05)",
                  },
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: 36,
                    color: active ? LG_RED : "rgba(255,255,255,0.4)",
                    transition: "color 0.18s",
                  }}
                >
                  {item.icon}
                </ListItemIcon>
                <ListItemText
                  primary={item.label}
                  secondary={item.desc}
                  primaryTypographyProps={{
                    fontSize: 14,
                    fontWeight: active ? 600 : 400,
                    color: active ? "#fff" : "rgba(255,255,255,0.6)",
                    lineHeight: 1.3,
                  }}
                  secondaryTypographyProps={{
                    fontSize: 11,
                    color: active ? alpha(LG_RED, 0.8) : "rgba(255,255,255,0.2)",
                    lineHeight: 1.4,
                  }}
                />
              </ListItemButton>
            );
          })}
        </List>

        {/* Bottom AI badge */}
        <Box
          sx={{
            mx: 1.5,
            mb: 2,
            p: 1.5,
            borderRadius: 2,
            background: "linear-gradient(135deg, rgba(165,0,52,0.12) 0%, rgba(125,0,40,0.08) 100%)",
            border: "1px solid rgba(165,0,52,0.2)",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
            <SmartToyIcon sx={{ fontSize: 16, color: LG_RED }} />
            <Typography sx={{ fontSize: 12, fontWeight: 600, color: "rgba(255,255,255,0.7)" }}>
              AI 자동화 에이전트
            </Typography>
          </Box>
          <Typography sx={{ fontSize: 10.5, color: "rgba(255,255,255,0.3)", lineHeight: 1.5 }}>
            Claude 기반 컴퓨터 제어 플랫폼
          </Typography>
        </Box>
      </Drawer>

      {/* Main content */}
      <Box
        component="main"
        sx={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          background: "#111111",
        }}
      >
        {/* Top bar */}
        <Box
          sx={{
            height: 56,
            px: 3,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: "1px solid rgba(255,255,255,0.06)",
            background: "#0D0D0D",
            flexShrink: 0,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            {/* Breadcrumb dot */}
            <Box
              sx={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: `linear-gradient(135deg, ${LG_RED}, #FF4D75)`,
                boxShadow: `0 0 8px ${alpha(LG_RED, 0.8)}`,
              }}
            />
            <Typography sx={{ fontSize: 13, color: "rgba(255,255,255,0.35)", letterSpacing: "0.02em" }}>
              {location.pathname.startsWith("/history") ? "실행 이력" : "작업 실행"}
            </Typography>
          </Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Box
              sx={{
                px: 1.5,
                py: 0.5,
                borderRadius: "20px",
                background: alpha(LG_RED, 0.1),
                border: `1px solid ${alpha(LG_RED, 0.25)}`,
              }}
            >
              <Typography sx={{ fontSize: 11, fontWeight: 600, color: LG_RED, letterSpacing: "0.04em" }}>
                POWERED BY CLAUDE
              </Typography>
            </Box>
          </Box>
        </Box>

        {/* Page content */}
        <Box
          sx={{
            flex: 1,
            overflow: "auto",
            p: 3,
          }}
        >
          {children}
        </Box>
      </Box>
    </Box>
  );
}

