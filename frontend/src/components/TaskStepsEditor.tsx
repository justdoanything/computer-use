import {
  Box,
  Button,
  Chip,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
  alpha,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import { COMMAND_TYPES, TaskStep } from "../types";

const LG_RED = "#A50034";

const CMD_COLORS: Record<string, string> = {
  open_url: "#60A5FA",
  mouse_click: "#F472B6",
  mouse_move: "#A78BFA",
  keyboard_type: "#34D399",
  keyboard_hotkey: "#FBBF24",
  screenshot: "#FB923C",
  llm_action: "#E879F9",
  shell_command: "#F59E0B",
  save_text: "#4ADE80",
  save_screenshot: "#F87171",
  wait: "#94A3B8",
};

interface Props {
  steps: TaskStep[];
  onChange: (steps: TaskStep[]) => void;
  readOnly?: boolean;
}

function renumber(steps: TaskStep[]): TaskStep[] {
  return steps.map((s, idx) => ({ ...s, order: idx + 1 }));
}

export default function TaskStepsEditor({ steps, onChange, readOnly = false }: Props) {
  const setStep = (idx: number, patch: Partial<TaskStep>) => {
    onChange(renumber(steps.map((s, i) => (i === idx ? { ...s, ...patch } : s))));
  };
  const addStep = () => {
    const next: TaskStep = { order: steps.length + 1, description: "", command_type: "llm_action", parameters: {} };
    onChange(renumber([...steps, next]));
  };
  const removeStep = (idx: number) => { onChange(renumber(steps.filter((_, i) => i !== idx))); };
  const move = (idx: number, dir: -1 | 1) => {
    const next = [...steps];
    const j = idx + dir;
    if (j < 0 || j >= next.length) return;
    [next[idx], next[j]] = [next[j], next[idx]];
    onChange(renumber(next));
  };

  if (steps.length === 0 && readOnly) {
    return (
      <Typography sx={{ color: "rgba(255,255,255,0.2)", fontSize: 13, textAlign: "center", py: 2 }}>
        단계 없음
      </Typography>
    );
  }

  return (
    <Box>
      <Table size="small" sx={{ tableLayout: "fixed" }}>
        <TableHead>
          <TableRow>
            <TableCell sx={{ width: 52, color: "rgba(255,255,255,0.3)", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
              #
            </TableCell>
            <TableCell sx={{ minWidth: 220, color: "rgba(255,255,255,0.3)", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
              작업 내용
            </TableCell>
            <TableCell sx={{ width: 180, color: "rgba(255,255,255,0.3)", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
              명령어
            </TableCell>
            <TableCell sx={{ color: "rgba(255,255,255,0.3)", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
              파라미터
            </TableCell>
            {!readOnly && (
              <TableCell sx={{ width: 108, borderBottom: "1px solid rgba(255,255,255,0.08)" }} />
            )}
          </TableRow>
        </TableHead>
        <TableBody>
          {steps.map((step, idx) => {
            const cmdColor = CMD_COLORS[step.command_type] ?? "#9CA3AF";
            return (
              <TableRow
                key={idx}
                sx={{
                  "&:hover": { background: "rgba(255,255,255,0.02)" },
                  "& .MuiTableCell-root": { borderBottom: "1px solid rgba(255,255,255,0.05)" },
                }}
              >
                <TableCell>
                  <Box
                    sx={{
                      width: 26,
                      height: 26,
                      borderRadius: "50%",
                      background: "rgba(255,255,255,0.05)",
                      border: "1px solid rgba(255,255,255,0.08)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Typography sx={{ fontSize: 11, fontWeight: 700, color: "rgba(255,255,255,0.4)" }}>
                      {step.order}
                    </Typography>
                  </Box>
                </TableCell>
                <TableCell>
                  <TextField
                    fullWidth
                    size="small"
                    multiline
                    placeholder="작업 내용을 입력하세요"
                    value={step.description}
                    onChange={(e) => setStep(idx, { description: e.target.value })}
                    disabled={readOnly}
                    variant="standard"
                    sx={{
                      "& .MuiInput-root": {
                        fontSize: 13,
                        color: "#F0F0F0",
                        "&:before": { borderBottomColor: "transparent" },
                        "&:after": { borderBottomColor: LG_RED },
                        "&:hover:not(.Mui-disabled):before": { borderBottomColor: "rgba(255,255,255,0.15)" },
                      },
                      "& .Mui-disabled": { color: "rgba(255,255,255,0.5) !important", WebkitTextFillColor: "rgba(255,255,255,0.5) !important" },
                    }}
                  />
                </TableCell>
                <TableCell>
                  {readOnly ? (
                    <Chip
                      label={step.command_type}
                      size="small"
                      sx={{
                        fontSize: 11,
                        height: 22,
                        background: alpha(cmdColor, 0.1),
                        color: cmdColor,
                        border: `1px solid ${alpha(cmdColor, 0.25)}`,
                        fontWeight: 500,
                      }}
                    />
                  ) : (
                    <TextField
                      select
                      size="small"
                      fullWidth
                      value={step.command_type}
                      onChange={(e) => setStep(idx, { command_type: e.target.value })}
                      sx={{
                        "& .MuiOutlinedInput-root": {
                          fontSize: 12,
                          "& fieldset": { borderColor: "rgba(255,255,255,0.08)" },
                          "&:hover fieldset": { borderColor: "rgba(255,255,255,0.18)" },
                          "&.Mui-focused fieldset": { borderColor: alpha(cmdColor, 0.6) },
                        },
                        "& .MuiSelect-select": { color: cmdColor, fontWeight: 500 },
                      }}
                    >
                      {COMMAND_TYPES.map((c) => (
                        <MenuItem key={c} value={c} sx={{ fontSize: 13, color: CMD_COLORS[c] ?? "#9CA3AF" }}>
                          {c}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                </TableCell>
                <TableCell>
                  <TextField
                    fullWidth
                    size="small"
                    multiline
                    placeholder="{}"
                    value={JSON.stringify(step.parameters ?? {}, null, 2)}
                    onChange={(e) => {
                      try {
                        const parsed = JSON.parse(e.target.value || "{}");
                        setStep(idx, { parameters: parsed });
                      } catch { /* ignore while typing */ }
                    }}
                    disabled={readOnly}
                    sx={{
                      "& .MuiOutlinedInput-root": {
                        fontSize: 11,
                        fontFamily: "monospace",
                        "& fieldset": { borderColor: "rgba(255,255,255,0.06)" },
                        "&:hover fieldset": { borderColor: "rgba(255,255,255,0.15)" },
                        "&.Mui-focused fieldset": { borderColor: alpha(LG_RED, 0.5) },
                      },
                      "& textarea": { color: "#A3E6A0", fontFamily: "monospace" },
                      "& .Mui-disabled textarea": { color: "rgba(163,230,160,0.5) !important", WebkitTextFillColor: "rgba(163,230,160,0.5) !important" },
                    }}
                  />
                </TableCell>
                {!readOnly && (
                  <TableCell>
                    <Stack direction="row" gap={0.25}>
                      <Tooltip title="위로">
                        <span>
                          <IconButton
                            size="small"
                            onClick={() => move(idx, -1)}
                            disabled={idx === 0}
                            sx={{ color: "rgba(255,255,255,0.2)", "&:hover": { color: "#fff" }, "&.Mui-disabled": { color: "rgba(255,255,255,0.07) !important" } }}
                          >
                            <ArrowUpwardIcon sx={{ fontSize: 14 }} />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title="아래로">
                        <span>
                          <IconButton
                            size="small"
                            onClick={() => move(idx, 1)}
                            disabled={idx === steps.length - 1}
                            sx={{ color: "rgba(255,255,255,0.2)", "&:hover": { color: "#fff" }, "&.Mui-disabled": { color: "rgba(255,255,255,0.07) !important" } }}
                          >
                            <ArrowDownwardIcon sx={{ fontSize: 14 }} />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title="삭제">
                        <IconButton
                          size="small"
                          onClick={() => removeStep(idx)}
                          sx={{ color: "rgba(255,255,255,0.2)", "&:hover": { color: "#FF4D4D" } }}
                        >
                          <DeleteOutlineIcon sx={{ fontSize: 14 }} />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {!readOnly && (
        <Box sx={{ mt: 1.5 }}>
          <Button
            startIcon={<AddIcon />}
            onClick={addStep}
            size="small"
            sx={{
              color: "rgba(255,255,255,0.4)",
              borderColor: "rgba(255,255,255,0.1)",
              "&:hover": { color: LG_RED, borderColor: alpha(LG_RED, 0.4), background: alpha(LG_RED, 0.05) },
            }}
            variant="outlined"
          >
            단계 추가
          </Button>
        </Box>
      )}
    </Box>
  );
}
