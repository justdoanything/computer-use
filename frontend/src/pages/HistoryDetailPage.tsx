import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  Divider,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableRow,
  Typography,
  alpha,
} from "@mui/material";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ErrorIcon from "@mui/icons-material/Error";
import HourglassEmptyIcon from "@mui/icons-material/HourglassEmpty";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ImageIcon from "@mui/icons-material/Image";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ScienceIcon from "@mui/icons-material/Science";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import TerminalIcon from "@mui/icons-material/Terminal";
import DesktopWindowsIcon from "@mui/icons-material/DesktopWindows";
import PublicIcon from "@mui/icons-material/Public";
import { getExecution } from "../api/executions";
import type { ExecutionDetail, ExecutionStep } from "../types";
import TaskStepsEditor from "../components/TaskStepsEditor";

const LG_RED = "#A50034";

// Convert an absolute server-side file path to a browser-accessible /files/ URL.
// Works by finding the "data/" segment in the path.
function toFileUrl(absPath: string): string {
  const normalized = absPath.replace(/\\/g, "/");
  const marker = "/data/";
  const idx = normalized.indexOf(marker);
  if (idx === -1) return "";
  return `/files/${normalized.slice(idx + marker.length)}`;
}

// Extract screenshot paths from a step's logs array
function screenshotUrls(logs: unknown[]): string[] {
  return (logs ?? [])
    .filter((l): l is { type: string; path: string } =>
      typeof l === "object" && l !== null && (l as any).type === "screenshot" && typeof (l as any).path === "string",
    )
    .map((l) => toFileUrl(l.path))
    .filter(Boolean);
}

type LogEntry = Record<string, unknown> & { type: string };

function formatEventLabel(ev: Record<string, unknown>): string {
  const kind = ev.event as string;
  switch (kind) {
    case "mouse_click":
      return `클릭 (${ev.x}, ${ev.y}) ${ev.button || "left"} ${ev.clicks || 1}회`;
    case "mouse_move":
      return `마우스 이동 (${ev.x}, ${ev.y})`;
    case "keyboard_type":
      return `텍스트 입력: "${String(ev.text).slice(0, 60)}${String(ev.text).length > 60 ? "…" : ""}"`;
    case "keyboard_hotkey":
      return `단축키: ${(ev.keys as string[]).join(" + ")}`;
    case "scroll":
      return `스크롤 ${ev.direction} ${ev.amount}px`;
    case "wait":
      return `대기 ${ev.seconds}초`;
    default:
      return kind ?? JSON.stringify(ev);
  }
}

function LlmPreconditionLog({ log }: { log: LogEntry }) {
  const executable = log.executable as boolean;
  const reason = log.reason as string | undefined;
  const instruction = log.instruction as string | undefined;
  return (
    <Box sx={{ mt: 1, p: 1.5, background: "rgba(0,0,0,0.25)", borderRadius: 1, border: `1px solid ${executable ? alpha("#22C55E", 0.2) : alpha("#FF4D4D", 0.25)}` }}>
      <Stack direction="row" alignItems="center" gap={1} sx={{ mb: (reason || instruction) ? 0.75 : 0 }}>
        <SmartToyIcon sx={{ fontSize: 13, color: "rgba(255,255,255,0.3)" }} />
        <Typography sx={{ fontSize: 10.5, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          LLM 사전 판단
        </Typography>
        <Chip
          label={executable ? "실행 가능" : "실행 불가"}
          size="small"
          sx={{
            fontSize: 10, height: 16,
            background: executable ? alpha("#22C55E", 0.15) : alpha("#FF4D4D", 0.15),
            color: executable ? "#22C55E" : "#FF6B6B",
            border: `1px solid ${executable ? alpha("#22C55E", 0.3) : alpha("#FF4D4D", 0.3)}`,
          }}
        />
      </Stack>
      {instruction && (
        <Typography sx={{ fontSize: 11.5, color: "rgba(255,255,255,0.6)", ml: 2.5, mb: reason ? 0.4 : 0, fontStyle: "italic" }}>
          "{instruction}"
        </Typography>
      )}
      {reason && (
        <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.5)", ml: 2.5 }}>{reason}</Typography>
      )}
    </Box>
  );
}

function InfoLogsSection({ logs }: { logs: LogEntry[] }) {
  const infoLogs = logs.filter((l) => l.type === "info" && l.message);
  if (infoLogs.length === 0) return null;
  return (
    <Box sx={{ mt: 1, p: 1.25, background: "rgba(0,0,0,0.2)", borderRadius: 1, border: "1px solid rgba(255,255,255,0.06)" }}>
      <Stack direction="row" alignItems="center" gap={0.75} sx={{ mb: 0.75 }}>
        <TerminalIcon sx={{ fontSize: 12, color: "rgba(255,255,255,0.25)" }} />
        <Typography sx={{ fontSize: 10.5, color: "rgba(255,255,255,0.25)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          실행 액션
        </Typography>
      </Stack>
      <Stack spacing={0.25}>
        {infoLogs.map((l, i) => (
          <Typography key={i} sx={{ fontSize: 11.5, fontFamily: "monospace", color: "rgba(255,255,255,0.45)" }}>
            {l.message as string}
          </Typography>
        ))}
      </Stack>
    </Box>
  );
}

function LlmEventsLog({ events }: { events: Record<string, unknown>[] }) {
  const [open, setOpen] = useState(true);
  if (events.length === 0) return null;
  return (
    <Box sx={{ mt: 1 }}>
      <Box
        onClick={() => setOpen((v) => !v)}
        sx={{
          display: "inline-flex", alignItems: "center", gap: 0.5, cursor: "pointer",
          px: 1, py: 0.4, borderRadius: 1,
          border: "1px solid rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.03)",
          "&:hover": { background: "rgba(255,255,255,0.06)" },
        }}
      >
        <SmartToyIcon sx={{ fontSize: 13, color: "rgba(255,255,255,0.4)" }} />
        <Typography sx={{ fontSize: 11.5, color: "rgba(255,255,255,0.4)" }}>
          LLM 결정 이벤트 {events.length}개
        </Typography>
        {open ? <ExpandLessIcon sx={{ fontSize: 14, color: "rgba(255,255,255,0.3)" }} /> : <ExpandMoreIcon sx={{ fontSize: 14, color: "rgba(255,255,255,0.3)" }} />}
      </Box>
      <Collapse in={open}>
        <Box sx={{ mt: 0.75, border: "1px solid rgba(255,255,255,0.08)", borderRadius: 1, overflow: "hidden" }}>
          <Table size="small">
            <TableBody>
              {events.map((ev, i) => (
                <TableRow key={i} sx={{ "&:last-child td": { border: 0 }, "& td": { borderColor: "rgba(255,255,255,0.05)", py: 0.5 } }}>
                  <TableCell sx={{ width: 28, color: "rgba(255,255,255,0.25)", fontSize: 11, fontFamily: "monospace", pr: 0 }}>
                    {i + 1}
                  </TableCell>
                  <TableCell sx={{ width: 100 }}>
                    <Chip label={ev.event as string} size="small" sx={{ fontSize: 10, height: 16, background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.5)" }} />
                  </TableCell>
                  <TableCell sx={{ fontSize: 12, fontFamily: "monospace", color: "rgba(255,255,255,0.6)" }}>
                    {formatEventLabel(ev)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      </Collapse>
    </Box>
  );
}


function RawJsonLog({ step }: { step: ExecutionStep }) {
  const [open, setOpen] = useState(true);
  return (
    <Box sx={{ mt: 1 }}>
      <Box
        onClick={() => setOpen((v) => !v)}
        sx={{
          display: "inline-flex", alignItems: "center", gap: 0.5, cursor: "pointer",
          px: 1, py: 0.4, borderRadius: 1,
          border: "1px solid rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.03)",
          "&:hover": { background: "rgba(255,255,255,0.06)" },
        }}
      >
        <TerminalIcon sx={{ fontSize: 13, color: "rgba(255,255,255,0.4)" }} />
        <Typography sx={{ fontSize: 11.5, color: "rgba(255,255,255,0.4)" }}>실행 로그</Typography>
        {open ? <ExpandLessIcon sx={{ fontSize: 14, color: "rgba(255,255,255,0.3)" }} /> : <ExpandMoreIcon sx={{ fontSize: 14, color: "rgba(255,255,255,0.3)" }} />}
      </Box>
      <Collapse in={open}>
        <Box
          component="pre"
          sx={{
            mt: 0.75, p: 1.25,
            background: "rgba(0,0,0,0.35)",
            border: "1px solid rgba(255,255,255,0.06)",
            borderRadius: 1.5,
            fontSize: 10.5, fontFamily: "monospace",
            color: "rgba(255,255,255,0.45)",
            overflow: "auto", maxHeight: 360,
            whiteSpace: "pre", lineHeight: 1.55,
          }}
        >
          {JSON.stringify(step, null, 2)}
        </Box>
      </Collapse>
    </Box>
  );
}

function LlmSection({ step }: { step: ExecutionStep }) {
  const logs = (step.logs ?? []) as LogEntry[];
  const precondition = logs.find((l) => l.type === "llm_precondition");
  const eventsLog = logs.find((l) => l.type === "llm_events");
  const events = eventsLog ? (eventsLog.events as Record<string, unknown>[]) : null;
  const hasContent = precondition || events || logs.some((l) => l.type === "info");
  if (!hasContent) return null;
  return (
    <Box>
      {precondition && <LlmPreconditionLog log={precondition} />}
      {events && <LlmEventsLog events={events} />}
      <InfoLogsSection logs={logs} />
    </Box>
  );
}

function ShellCommandLog({ step }: { step: ExecutionStep }) {
  const logs = (step.logs ?? []) as LogEntry[];
  const inputLog = logs.find((l) => l.type === "shell_input");
  const outputLog = logs.find((l) => l.type === "shell_output");
  if (!inputLog && !outputLog) return null;

  const stdout = outputLog?.stdout as string | undefined;
  const stderr = outputLog?.stderr as string | undefined;
  const returncode = outputLog?.returncode as number | undefined;
  const failed = returncode !== undefined && returncode !== 0;

  return (
    <Box sx={{ mt: 1, borderRadius: 1.5, border: `1px solid ${failed ? "rgba(255,77,77,0.25)" : "rgba(255,255,255,0.08)"}`, overflow: "hidden" }}>
      {/* Command header */}
      <Box sx={{ px: 1.5, py: 0.75, background: "rgba(0,0,0,0.3)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <Stack direction="row" alignItems="center" gap={1}>
          <TerminalIcon sx={{ fontSize: 13, color: "#F59E0B" }} />
          <Typography sx={{ fontSize: 10.5, color: "#F59E0B", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Shell
          </Typography>
          {returncode !== undefined && (
            <Chip
              label={`exit ${returncode}`}
              size="small"
              sx={{
                fontSize: 10, height: 16,
                background: failed ? "rgba(255,77,77,0.15)" : "rgba(34,197,94,0.15)",
                color: failed ? "#FF6B6B" : "#22C55E",
                border: `1px solid ${failed ? "rgba(255,77,77,0.3)" : "rgba(34,197,94,0.3)"}`,
              }}
            />
          )}
        </Stack>
      </Box>
      {/* Command */}
      {inputLog && (
        <Box component="pre" sx={{ m: 0, px: 1.5, py: 0.75, fontSize: 12, fontFamily: "monospace", color: "#E2E8F0", background: "rgba(0,0,0,0.25)", borderBottom: "1px solid rgba(255,255,255,0.05)", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
          $ {inputLog.command as string}
        </Box>
      )}
      {/* stdout */}
      {stdout && (
        <Box component="pre" sx={{ m: 0, px: 1.5, py: 0.75, fontSize: 11.5, fontFamily: "monospace", color: "rgba(255,255,255,0.55)", whiteSpace: "pre-wrap", wordBreak: "break-all", maxHeight: 200, overflow: "auto" }}>
          {stdout}
        </Box>
      )}
      {/* stderr */}
      {stderr && (
        <Box component="pre" sx={{ m: 0, px: 1.5, py: 0.75, fontSize: 11.5, fontFamily: "monospace", color: "#FF6B6B", background: "rgba(255,77,77,0.05)", whiteSpace: "pre-wrap", wordBreak: "break-all", maxHeight: 200, overflow: "auto" }}>
          {stderr}
        </Box>
      )}
    </Box>
  );
}

// If the step result text contains a saved image path, extract it
function resultImageUrl(step: ExecutionStep): string | null {
  if (!step.result) return null;
  const match = step.result.match(/(?:saved screenshot|screenshot saved):\s*(.+)/);
  if (!match) return null;
  return toFileUrl(match[1].trim());
}

const statusConfig = (s: string) => {
  if (s === "success") return { color: "#22C55E", bg: alpha("#22C55E", 0.1), border: alpha("#22C55E", 0.25), label: "성공", icon: <CheckCircleIcon sx={{ fontSize: 14, color: "#22C55E" }} /> };
  if (s === "failed") return { color: "#FF4D4D", bg: alpha("#FF4D4D", 0.1), border: alpha("#FF4D4D", 0.25), label: "실패", icon: <ErrorIcon sx={{ fontSize: 14, color: "#FF4D4D" }} /> };
  return { color: "#9CA3AF", bg: "rgba(156,163,175,0.1)", border: "rgba(156,163,175,0.2)", label: s, icon: <HourglassEmptyIcon sx={{ fontSize: 14 }} /> };
};

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Paper sx={{ mb: 2, background: "#161616", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 2, overflow: "hidden" }}>
      <Box sx={{ px: 2.5, py: 1.5, borderBottom: "1px solid rgba(255,255,255,0.06)", background: "rgba(255,255,255,0.02)" }}>
        <Typography sx={{ fontSize: 11, fontWeight: 600, color: "rgba(255,255,255,0.35)", letterSpacing: "0.1em", textTransform: "uppercase" }}>
          {title}
        </Typography>
      </Box>
      <Box sx={{ p: 2.5 }}>{children}</Box>
    </Paper>
  );
}

// Lazy-expanding image grid for a step
function StepImages({ urls }: { urls: string[] }) {
  const [open, setOpen] = useState(true);
  if (urls.length === 0) return null;
  return (
    <Box sx={{ mt: 1 }}>
      <Box
        onClick={() => setOpen((v) => !v)}
        sx={{
          display: "inline-flex",
          alignItems: "center",
          gap: 0.5,
          cursor: "pointer",
          px: 1,
          py: 0.4,
          borderRadius: 1,
          border: "1px solid rgba(255,255,255,0.1)",
          background: "rgba(255,255,255,0.03)",
          "&:hover": { background: "rgba(255,255,255,0.06)" },
        }}
      >
        <ImageIcon sx={{ fontSize: 14, color: "rgba(255,255,255,0.4)" }} />
        <Typography sx={{ fontSize: 11.5, color: "rgba(255,255,255,0.4)" }}>
          스크린샷 {urls.length}장
        </Typography>
        {open ? <ExpandLessIcon sx={{ fontSize: 14, color: "rgba(255,255,255,0.3)" }} /> : <ExpandMoreIcon sx={{ fontSize: 14, color: "rgba(255,255,255,0.3)" }} />}
      </Box>
      <Collapse in={open}>
        <Box
          sx={{
            mt: 1,
            display: "flex",
            flexWrap: "wrap",
            gap: 1,
          }}
        >
          {urls.map((url) => (
            <Box
              key={url}
              component="a"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              sx={{
                display: "block",
                borderRadius: 1.5,
                overflow: "hidden",
                border: "1px solid rgba(255,255,255,0.1)",
                lineHeight: 0,
                transition: "border-color 0.2s",
                "&:hover": { borderColor: LG_RED },
              }}
            >
              <Box
                component="img"
                src={url}
                alt="screenshot"
                sx={{
                  display: "block",
                  maxWidth: 480,
                  maxHeight: 300,
                  width: "auto",
                  height: "auto",
                  objectFit: "contain",
                  background: "#000",
                }}
              />
            </Box>
          ))}
        </Box>
      </Collapse>
    </Box>
  );
}

export default function HistoryDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [exec, setExec] = useState<ExecutionDetail | null>(null);

  useEffect(() => {
    if (id) getExecution(Number(id)).then(setExec);
  }, [id]);

  if (!exec) return null;

  const sc = statusConfig(exec.status);
  const duration = exec.finished_at
    ? ((new Date(exec.finished_at).getTime() - new Date(exec.started_at).getTime()) / 1000).toFixed(1)
    : null;

  return (
    <Box>
      {/* Header */}
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 3 }}>
        <Box>
          <Stack direction="row" alignItems="center" gap={1.5} sx={{ mb: 0.5 }}>
            <Typography variant="h5" sx={{ color: "#fff" }}>실행 #{exec.id}</Typography>
            <Chip
              icon={sc.icon}
              label={sc.label}
              size="small"
              sx={{ fontSize: 12, fontWeight: 600, height: 24, background: sc.bg, color: sc.color, border: `1px solid ${sc.border}`, "& .MuiChip-icon": { ml: 0.8 } }}
            />
            {exec.task_version && (
              <Chip label={`V${exec.task_version}`} size="small" sx={{ fontSize: 11, height: 22, background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.5)", border: "1px solid rgba(255,255,255,0.1)" }} />
            )}
            <Chip
              icon={exec.mode === "unified"
                ? <DesktopWindowsIcon sx={{ fontSize: "12px !important" }} />
                : exec.mode === "computer"
                  ? <DesktopWindowsIcon sx={{ fontSize: "12px !important" }} />
                  : <PublicIcon sx={{ fontSize: "12px !important" }} />}
              label={exec.mode === "unified" ? "통합" : exec.mode === "computer" ? "컴퓨터" : "브라우저"}
              size="small"
              sx={{
                fontSize: 11, height: 22,
                background: exec.mode === "unified" || exec.mode === "computer" ? alpha("#A50034", 0.12) : "rgba(255,255,255,0.06)",
                color: exec.mode === "unified" || exec.mode === "computer" ? "#CC003F" : "rgba(255,255,255,0.45)",
                border: `1px solid ${exec.mode === "unified" || exec.mode === "computer" ? alpha("#A50034", 0.3) : "rgba(255,255,255,0.1)"}`,
                "& .MuiChip-icon": { ml: 0.5 },
              }}
            />
          </Stack>
          <Stack direction="row" alignItems="center" gap={1.5} sx={{ pl: 0.5 }}>
            <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.35)" }}>{exec.task_name}</Typography>
            {exec.task_id != null ? (
              <Chip
                label={`작업 #${exec.task_id}`}
                size="small"
                sx={{
                  fontSize: 11, height: 20, fontFamily: "monospace", fontWeight: 600,
                  background: alpha(LG_RED, 0.1), color: "#CC003F",
                  border: `1px solid ${alpha(LG_RED, 0.25)}`,
                }}
              />
            ) : (
              <Chip
                icon={<ScienceIcon sx={{ fontSize: "12px !important" }} />}
                label="실행 검증"
                size="small"
                sx={{
                  fontSize: 11, height: 20, fontWeight: 600,
                  background: "rgba(251,191,36,0.1)", color: "#FBBF24",
                  border: "1px solid rgba(251,191,36,0.25)",
                  "& .MuiChip-icon": { color: "#FBBF24", ml: 0.5 },
                }}
              />
            )}
          </Stack>
        </Box>
        <Button startIcon={<ArrowBackIcon />} onClick={() => navigate("/history")} sx={{ color: "rgba(255,255,255,0.4)", borderColor: "rgba(255,255,255,0.12)" }} variant="outlined" size="small">
          목록으로
        </Button>
      </Stack>

      {/* Summary */}
      <SectionCard title="실행 정보">
        <Stack direction="row" gap={3} flexWrap="wrap">
          {[
            { label: "실행 ID", value: `#${exec.id}` },
            { label: "작업 ID", value: exec.task_id != null ? `#${exec.task_id}` : "—" },
            { label: "시작", value: new Date(exec.started_at).toLocaleString("ko-KR") },
            { label: "종료", value: exec.finished_at ? new Date(exec.finished_at).toLocaleString("ko-KR") : "—" },
            { label: "소요 시간", value: duration ? `${duration}초` : "—" },
            { label: "단계 수", value: `${exec.steps.length}개` },
          ].map((item) => (
            <Box key={item.label}>
              <Typography sx={{ fontSize: 10.5, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: "0.08em", mb: 0.5 }}>{item.label}</Typography>
              <Typography sx={{ fontSize: 14, fontWeight: 600, color: "#F0F0F0" }}>{item.value}</Typography>
            </Box>
          ))}
        </Stack>
        {exec.error && (
          <Alert severity="error" sx={{ mt: 2, background: alpha("#FF4D4D", 0.08), border: `1px solid ${alpha("#FF4D4D", 0.2)}`, borderRadius: 1.5 }}>{exec.error}</Alert>
        )}
        {exec.final_result && (
          <Box component="pre" sx={{ mt: 2, p: 1.5, background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 1.5, fontSize: 12, fontFamily: "monospace", color: "#A3E6A0", overflow: "auto", whiteSpace: "pre-wrap" }}>
            {exec.final_result}
          </Box>
        )}
      </SectionCard>

      {/* Steps snapshot */}
      <SectionCard title="작업 구성 (스냅샷)">
        <TaskStepsEditor steps={exec.steps_snapshot} onChange={() => {}} readOnly />
      </SectionCard>

      {/* Step results */}
      <SectionCard title="단계별 실행 결과">
        <Stack spacing={0}>
          {exec.steps.map((s, idx) => {
            const sc2 = statusConfig(s.status);
            const imgUrls = [
              ...screenshotUrls(s.logs),
              ...(resultImageUrl(s) ? [resultImageUrl(s)!] : []),
            ];
            // deduplicate
            const uniqueImgUrls = [...new Set(imgUrls)];

            return (
              <Box key={s.order}>
                <Box sx={{ py: 1.5 }}>
                  <Stack direction="row" alignItems="flex-start" spacing={1.5}>
                    {/* Step number badge */}
                    <Box sx={{ minWidth: 28, height: 28, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", background: sc2.bg, border: `1px solid ${sc2.border}`, flexShrink: 0, mt: 0.25 }}>
                      <Typography sx={{ fontSize: 11, fontWeight: 700, color: sc2.color }}>{s.order}</Typography>
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      {/* Title row */}
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mb: 0.5 }}>
                        <Typography sx={{ fontSize: 13.5, fontWeight: 600, color: "#F0F0F0" }}>
                          {s.description || s.command_type}
                        </Typography>
                        <Chip label={s.command_type} size="small" sx={{ fontSize: 10, height: 18, background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.4)", border: "1px solid rgba(255,255,255,0.08)" }} />
                        <Chip
                          icon={sc2.icon}
                          label={sc2.label}
                          size="small"
                          sx={{ fontSize: 10, height: 18, fontWeight: 600, background: sc2.bg, color: sc2.color, border: `1px solid ${sc2.border}`, "& .MuiChip-icon": { ml: 0.5, "& svg": { fontSize: "12px !important" } } }}
                        />
                        {s.started_at && s.finished_at && (
                          <Typography sx={{ fontSize: 11, color: "rgba(255,255,255,0.25)" }}>
                            {((new Date(s.finished_at).getTime() - new Date(s.started_at).getTime()) / 1000).toFixed(2)}s
                          </Typography>
                        )}
                      </Stack>
                      {/* Result text */}
                      {s.result && (
                        <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.45)", mt: 0.25 }}>{s.result}</Typography>
                      )}
                      {/* Error */}
                      {s.error && (
                        <Typography sx={{ fontSize: 12, color: "#FF6B6B", mt: 0.25 }}>{s.error}</Typography>
                      )}
                      {/* 1. shell_command 로그 */}
                      <ShellCommandLog step={s} />
                      {/* 2. LLM 결정 이벤트 */}
                      <LlmSection step={s} />
                      {/* 3. 스크린샷 */}
                      <StepImages urls={uniqueImgUrls} />
                      {/* 4. 실행 로그 (raw JSON) */}
                      <RawJsonLog step={s} />
                    </Box>
                  </Stack>
                </Box>
                {idx < exec.steps.length - 1 && <Divider sx={{ borderColor: "rgba(255,255,255,0.05)" }} />}
              </Box>
            );
          })}
        </Stack>
      </SectionCard>
    </Box>
  );
}
