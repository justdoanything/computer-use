import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  Divider,
  IconButton,
  LinearProgress,
  Paper,
  Stack,
  Tooltip,
  Typography,
  alpha,
  keyframes,
} from "@mui/material";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ErrorIcon from "@mui/icons-material/Error";
import RadioButtonUncheckedIcon from "@mui/icons-material/RadioButtonUnchecked";
import StopCircleIcon from "@mui/icons-material/StopCircle";
import CancelIcon from "@mui/icons-material/Cancel";
import type { LiveStep } from "../types";

const LG_RED = "#A50034";
const ORANGE = "#FF8C00";

const pulse = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
`;

const stepStatusConfig = (status: LiveStep["status"]) => {
  if (status === "success") return {
    icon: <CheckCircleIcon sx={{ fontSize: 18, color: "#22C55E" }} />,
    color: "#22C55E", bg: alpha("#22C55E", 0.08), label: "완료",
  };
  if (status === "failed") return {
    icon: <ErrorIcon sx={{ fontSize: 18, color: "#FF4D4D" }} />,
    color: "#FF4D4D", bg: alpha("#FF4D4D", 0.08), label: "실패",
  };
  if (status === "cancelled") return {
    icon: <CancelIcon sx={{ fontSize: 18, color: ORANGE }} />,
    color: ORANGE, bg: alpha(ORANGE, 0.08), label: "취소됨",
  };
  if (status === "running") return {
    icon: <CircularProgress size={16} sx={{ color: LG_RED }} />,
    color: LG_RED, bg: alpha(LG_RED, 0.08), label: "실행 중",
  };
  return {
    icon: <RadioButtonUncheckedIcon sx={{ fontSize: 18, color: "rgba(255,255,255,0.2)" }} />,
    color: "rgba(255,255,255,0.2)", bg: "transparent", label: "대기",
  };
};

interface Props {
  steps: LiveStep[];
  done: boolean;
  finalStatus?: string;
  finalResult?: string | null;
  finalError?: string | null;
  onCancel?: () => void;
  cancelling?: boolean;
}

export default function ExecutionProgressPanel({ steps, done, finalStatus, finalResult, finalError, onCancel, cancelling }: Props) {
  const completedCount = steps.filter((s) => s.status === "success" || s.status === "failed").length;
  const runningStep = steps.find((s) => s.status === "running");

  const borderColor = done
    ? finalStatus === "success" ? alpha("#22C55E", 0.3)
      : finalStatus === "cancelled" ? alpha(ORANGE, 0.3)
      : alpha("#FF4D4D", 0.3)
    : cancelling ? alpha(ORANGE, 0.3)
    : alpha(LG_RED, 0.3);

  const headerBg = done
    ? finalStatus === "success" ? alpha("#22C55E", 0.06)
      : finalStatus === "cancelled" ? alpha(ORANGE, 0.06)
      : alpha("#FF4D4D", 0.06)
    : cancelling ? alpha(ORANGE, 0.06)
    : alpha(LG_RED, 0.06);

  return (
    <Paper
      sx={{
        background: "#161616",
        border: `1px solid ${borderColor}`,
        borderRadius: 2,
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <Box
        sx={{
          px: 2.5,
          py: 1.5,
          background: headerBg,
          borderBottom: "1px solid rgba(255,255,255,0.06)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Stack direction="row" alignItems="center" gap={1.5}>
          {!done && (
            <Box sx={{ animation: `${pulse} 1.5s ease-in-out infinite` }}>
              <Box
                sx={{
                  width: 8, height: 8, borderRadius: "50%",
                  background: LG_RED,
                  boxShadow: `0 0 8px ${alpha(LG_RED, 0.8)}`,
                }}
              />
            </Box>
          )}
          <Typography sx={{ fontSize: 13, fontWeight: 600, color: "#F0F0F0" }}>
            {done
              ? finalStatus === "cancelled" ? "실행 취소됨" : "실행 완료"
              : cancelling ? "취소 중..." : "실행 중..."}
          </Typography>
          {!done && !cancelling && runningStep && (
            <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.4)" }}>
              [{runningStep.order}] {runningStep.description || runningStep.command_type}
            </Typography>
          )}
        </Stack>
        <Stack direction="row" alignItems="center" gap={1.5}>
          <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.3)" }}>
            {completedCount} / {steps.length}
          </Typography>
          {!done && onCancel && (
            <Tooltip title="현재 스텝 완료 후 실행 중단">
              <IconButton
                size="small"
                onClick={onCancel}
                disabled={cancelling}
                sx={{
                  color: cancelling ? "rgba(255,255,255,0.2)" : ORANGE,
                  border: `1px solid ${cancelling ? "rgba(255,255,255,0.1)" : alpha(ORANGE, 0.4)}`,
                  borderRadius: 1,
                  p: 0.5,
                  "&:hover": { background: alpha(ORANGE, 0.1) },
                }}
              >
                <StopCircleIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
          )}
          {done && finalStatus && (
            <Chip
              label={finalStatus === "success" ? "성공" : finalStatus === "cancelled" ? "취소됨" : "실패"}
              size="small"
              sx={{
                fontSize: 11, fontWeight: 600, height: 22,
                background: finalStatus === "success"
                  ? alpha("#22C55E", 0.12)
                  : finalStatus === "cancelled"
                  ? alpha(ORANGE, 0.12)
                  : alpha("#FF4D4D", 0.12),
                color: finalStatus === "success" ? "#22C55E" : finalStatus === "cancelled" ? ORANGE : "#FF4D4D",
                border: `1px solid ${finalStatus === "success" ? alpha("#22C55E", 0.3) : finalStatus === "cancelled" ? alpha(ORANGE, 0.3) : alpha("#FF4D4D", 0.3)}`,
              }}
            />
          )}
        </Stack>
      </Box>

      {/* Progress bar */}
      <LinearProgress
        variant="determinate"
        value={done ? 100 : steps.length > 0 ? (completedCount / steps.length) * 100 : 0}
        sx={{
          height: 3,
          borderRadius: 0,
          background: "rgba(255,255,255,0.06)",
          "& .MuiLinearProgress-bar": {
            background: done && finalStatus === "failed"
              ? "linear-gradient(90deg, #7D0028, #FF4D4D)"
              : done && finalStatus === "cancelled"
              ? `linear-gradient(90deg, #8B4500, ${ORANGE})`
              : `linear-gradient(90deg, ${LG_RED}, #FF4D75)`,
            boxShadow: (done && (finalStatus === "failed" || finalStatus === "cancelled"))
              ? "none"
              : `0 0 12px ${alpha(LG_RED, 0.6)}`,
            transition: "transform 0.5s ease",
          },
        }}
      />

      {/* Steps list */}
      <Box sx={{ px: 2.5, py: 1.5 }}>
        {steps.map((step, idx) => {
          const sc = stepStatusConfig(step.status);
          return (
            <Box key={step.order}>
              <Stack
                direction="row"
                alignItems="flex-start"
                spacing={1.5}
                sx={{
                  py: 1,
                  borderRadius: 1.5,
                  px: 1,
                  mx: -1,
                  background: step.status === "running" ? alpha(LG_RED, 0.05) : "transparent",
                  transition: "background 0.3s",
                }}
              >
                <Box sx={{ minWidth: 20, mt: 0.1, display: "flex", alignItems: "center" }}>{sc.icon}</Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                    <Typography
                      sx={{
                        fontSize: 13,
                        fontWeight: step.status === "running" ? 600 : 400,
                        color: step.status === "running" ? "#F0F0F0" : step.status === "pending" ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.7)",
                      }}
                    >
                      {step.description || step.command_type}
                    </Typography>
                    <Chip
                      label={step.command_type}
                      size="small"
                      sx={{
                        fontSize: 10, height: 18,
                        background: "rgba(255,255,255,0.05)",
                        color: "rgba(255,255,255,0.3)",
                        border: "1px solid rgba(255,255,255,0.07)",
                      }}
                    />
                    {step.status !== "pending" && (
                      <Chip
                        label={sc.label}
                        size="small"
                        sx={{
                          fontSize: 10, height: 18, fontWeight: 600,
                          background: sc.bg,
                          color: sc.color,
                          border: `1px solid ${alpha(sc.color, 0.25)}`,
                        }}
                      />
                    )}
                  </Stack>
                  {step.result && (
                    <Typography sx={{ fontSize: 11.5, color: "rgba(255,255,255,0.35)", mt: 0.25 }}>
                      {step.result}
                    </Typography>
                  )}
                  {step.error && (
                    <Typography sx={{ fontSize: 11.5, color: "#FF6B6B", mt: 0.25 }}>
                      {step.error}
                    </Typography>
                  )}
                </Box>
              </Stack>
              {idx < steps.length - 1 && (
                <Divider sx={{ borderColor: "rgba(255,255,255,0.04)", ml: 4.5 }} />
              )}
            </Box>
          );
        })}
      </Box>

      {/* Final output */}
      {done && finalResult && (
        <Box sx={{ px: 2.5, pb: 2 }}>
          <Divider sx={{ borderColor: "rgba(255,255,255,0.06)", mb: 1.5 }} />
          <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: "rgba(255,255,255,0.3)", letterSpacing: "0.08em", textTransform: "uppercase", mb: 1 }}>
            최종 결과
          </Typography>
          <Box
            component="pre"
            sx={{
              p: 1.5,
              background: "rgba(0,0,0,0.3)",
              border: "1px solid rgba(255,255,255,0.06)",
              borderRadius: 1.5,
              fontSize: 12,
              fontFamily: "monospace",
              color: "#A3E6A0",
              overflow: "auto",
              whiteSpace: "pre-wrap",
            }}
          >
            {finalResult}
          </Box>
        </Box>
      )}
      {done && finalStatus === "failed" && finalError && (
        <Box sx={{ px: 2.5, pb: 2 }}>
          <Alert
            severity="error"
            sx={{ background: alpha("#FF4D4D", 0.08), border: `1px solid ${alpha("#FF4D4D", 0.2)}`, borderRadius: 1.5 }}
          >
            {finalError}
          </Alert>
        </Box>
      )}
      {done && finalStatus === "cancelled" && finalError && (
        <Box sx={{ px: 2.5, pb: 2 }}>
          <Alert
            severity="warning"
            sx={{ background: alpha(ORANGE, 0.08), border: `1px solid ${alpha(ORANGE, 0.2)}`, borderRadius: 1.5 }}
          >
            {finalError}
          </Alert>
        </Box>
      )}
    </Paper>
  );
}
