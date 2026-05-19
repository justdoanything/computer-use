import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Paper,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
  CircularProgress,
  alpha,
  Chip,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import SaveIcon from "@mui/icons-material/Save";
import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";
import VisibilityIcon from "@mui/icons-material/Visibility";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOff";
import EditNoteIcon from "@mui/icons-material/EditNote";
import TaskStepsEditor from "../components/TaskStepsEditor";
import ExecutionProgressPanel from "../components/ExecutionProgressPanel";
import { createTask, getTask, updateTask } from "../api/tasks";
import { cancelExecution, startExecution, streamExecution } from "../api/executions";
import { generatePlan } from "../api/planner";
import type { LiveStep, TaskDetail, TaskStep } from "../types";

const LG_RED = "#A50034";

// 3×3 position grid
const POSITIONS = [
  ["top-left",    "top",    "top-right"   ],
  ["left",        "center", "right"       ],
  ["bottom-left", "bottom", "bottom-right"],
] as const;

const POS_LABELS: Record<string, string> = {
  "top-left": "좌상단", "top": "상단 중앙", "top-right": "우상단",
  "left": "좌측 중앙", "center": "정중앙", "right": "우측 중앙",
  "bottom-left": "좌하단", "bottom": "하단 중앙", "bottom-right": "우하단",
};

function WindowPositionPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Tooltip title={POS_LABELS[value] ?? value} placement="top">
      <Box
        sx={{
          display: "inline-grid",
          gridTemplateColumns: "repeat(3, 20px)",
          gridTemplateRows: "repeat(3, 20px)",
          gap: "3px",
          p: "6px",
          borderRadius: 1.5,
          border: "1px solid rgba(255,255,255,0.1)",
          background: "rgba(255,255,255,0.02)",
        }}
      >
        {POSITIONS.flat().map((pos) => (
          <Box
            key={pos}
            onClick={() => onChange(pos)}
            sx={{
              width: 20,
              height: 20,
              borderRadius: "4px",
              cursor: "pointer",
              transition: "all 0.15s",
              background: value === pos
                ? LG_RED
                : "rgba(255,255,255,0.08)",
              boxShadow: value === pos
                ? `0 0 8px ${alpha(LG_RED, 0.7)}`
                : "none",
              "&:hover": {
                background: value === pos ? LG_RED : alpha(LG_RED, 0.35),
              },
            }}
          />
        ))}
      </Box>
    </Tooltip>
  );
}

interface Props { mode: "create" | "edit"; }

function SectionCard({ children, sx = {} }: { children: React.ReactNode; sx?: object }) {
  return (
    <Paper
      sx={{
        p: 2.5,
        mb: 2,
        background: "#161616",
        border: "1px solid rgba(255,255,255,0.07)",
        borderRadius: 2,
        ...sx,
      }}
    >
      {children}
    </Paper>
  );
}

export default function TaskEditorPage({ mode }: Props) {
  const { id } = useParams();
  const navigate = useNavigate();

  const [task, setTask] = useState<TaskDetail | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [steps, setSteps] = useState<TaskStep[]>([]);
  const [usePlanner, setUsePlanner] = useState(false);
  const [plannerPrompt, setPlannerPrompt] = useState("");
  const [planning, setPlanning] = useState(false);
  const [visible, setVisible] = useState(true);
  const [windowWidth, setWindowWidth] = useState(1280);
  const [windowHeight, setWindowHeight] = useState(900);
  const [windowPosition, setWindowPosition] = useState("center");

  const [running, setRunning] = useState(false);
  const [liveSteps, setLiveSteps] = useState<LiveStep[]>([]);
  const [execDone, setExecDone] = useState(false);
  const [finalStatus, setFinalStatus] = useState<string | undefined>();
  const [finalResult, setFinalResult] = useState<string | null>(null);
  const [finalError, setFinalError] = useState<string | null>(null);
  const [execId, setExecId] = useState<number | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const stopStreamRef = useRef<(() => void) | null>(null);

  const [dirty, setDirty] = useState(false);
  const [executedOk, setExecutedOk] = useState(false);
  const [versionDialogOpen, setVersionDialogOpen] = useState(false);

  useEffect(() => {
    if (mode === "edit" && id) {
      getTask(Number(id)).then((t) => {
        setTask(t);
        setName(t.name);
        setDescription(t.description);
        const latest = t.versions.find((v) => v.version === t.current_version);
        setSteps(latest?.steps ?? []);
      });
    }
  }, [id, mode]);

  useEffect(() => () => { stopStreamRef.current?.(); }, []);

  const canSubmit = useMemo(
    () => executedOk && !dirty && steps.length > 0,
    [executedOk, dirty, steps],
  );

  const markChanged = () => { setDirty(true); setExecutedOk(false); };
  const handleStepsChange = (next: TaskStep[]) => { setSteps(next); markChanged(); };

  const handlePlannerGenerate = async () => {
    if (!plannerPrompt.trim()) return;
    setPlanning(true);
    try {
      const res = await generatePlan({ prompt: plannerPrompt });
      setName((prev) => prev || res.name);
      setDescription((prev) => prev || res.description);
      setSteps(res.steps);
      markChanged();
    } catch (e: any) {
      alert(`Planner 호출 실패: ${e?.response?.data?.detail || e?.message}`);
    } finally {
      setPlanning(false);
    }
  };

  const handleCancel = async () => {
    if (execId === null) return;
    setCancelling(true);
    try {
      await cancelExecution(execId);
    } catch (e: any) {
      alert(`취소 실패: ${e?.response?.data?.detail || e?.message}`);
      setCancelling(false);
    }
  };

  const handleRun = async () => {
    stopStreamRef.current?.();
    setRunning(true);
    setExecDone(false);
    setFinalStatus(undefined);
    setFinalResult(null);
    setFinalError(null);
    setExecId(null);
    setCancelling(false);
    setLiveSteps(
      steps.map((s) => ({
        order: s.order,
        command_type: s.command_type,
        description: s.description,
        status: "pending",
      })),
    );
    try {
      const newExecId = await startExecution({
        name: name || "ad-hoc",
        task_id: task?.id ?? null,
        task_version: task?.current_version ?? null,
        steps,
        visible,
        window_width: windowWidth,
        window_height: windowHeight,
        window_position: windowPosition,
      });
      setExecId(newExecId);
      const stop = streamExecution(
        newExecId,
        (ev) => {
          if (ev.type === "step_start" && ev.order !== undefined) {
            setLiveSteps((prev) =>
              prev.map((s) => s.order === ev.order ? { ...s, status: "running" } : s),
            );
          } else if (ev.type === "step_done" && ev.order !== undefined) {
            setLiveSteps((prev) =>
              prev.map((s) =>
                s.order === ev.order
                  ? { ...s, status: (ev.status as LiveStep["status"]) ?? "failed", result: ev.result ?? null, error: ev.error ?? null }
                  : s,
              ),
            );
          } else if (ev.type === "done") {
            setFinalStatus(ev.status);
            setFinalResult(ev.final_result ?? null);
            setFinalError(ev.error ?? null);
            setExecDone(true);
            setRunning(false);
            setCancelling(false);
            if (ev.status === "success") { setExecutedOk(true); setDirty(false); }
          }
        },
        () => { setRunning(false); setExecDone(true); },
      );
      stopStreamRef.current = stop;
    } catch (e: any) {
      alert(`실행 시작 실패: ${e?.response?.data?.detail || e?.message}`);
      setRunning(false);
      setExecDone(true);
    }
  };

  const handleSubmit = async () => {
    if (mode === "create") {
      const created = await createTask({ name, description, steps });
      navigate(`/tasks/${created.id}`);
    } else if (task) {
      const updated = await updateTask(task.id, { name, description, steps });
      setTask(updated);
      setDirty(false);
      setExecutedOk(false);
    }
  };

  return (
    <Box>
      {/* Page header */}
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 3 }}>
        <Box>
          <Stack direction="row" alignItems="center" gap={1.5} sx={{ mb: 0.5 }}>
            <Box
              sx={{
                p: 0.75, borderRadius: "8px",
                background: alpha(LG_RED, 0.15),
                border: `1px solid ${alpha(LG_RED, 0.25)}`,
                display: "flex",
              }}
            >
              <EditNoteIcon sx={{ fontSize: 18, color: LG_RED }} />
            </Box>
            <Typography variant="h5" sx={{ color: "#fff" }}>
              {mode === "create" ? "새 작업 생성" : task?.name ?? "작업 상세"}
            </Typography>
            {mode === "edit" && task && (
              <Chip
                label={`V${task.current_version}`}
                size="small"
                sx={{ background: alpha(LG_RED, 0.1), color: LG_RED, border: `1px solid ${alpha(LG_RED, 0.3)}`, fontSize: 11 }}
              />
            )}
          </Stack>
          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.35)", pl: 0.5 }}>
            {mode === "create" ? "새로운 자동화 작업을 구성하고 실행하세요" : "작업을 수정하고 재실행하세요"}
          </Typography>
        </Box>
        <Stack direction="row" gap={1} alignItems="center">
          <Button variant="outlined" size="small" onClick={() => navigate("/tasks")} sx={{ color: "rgba(255,255,255,0.5)", borderColor: "rgba(255,255,255,0.12)" }}>
            목록으로
          </Button>
          {mode === "edit" && (
            <Button variant="outlined" size="small" onClick={() => setVersionDialogOpen(true)} sx={{ color: "rgba(255,255,255,0.5)", borderColor: "rgba(255,255,255,0.12)" }}>
              버전 이력
            </Button>
          )}
        </Stack>
      </Stack>

      {/* Planner section (create mode) */}
      {mode === "create" && (
        <SectionCard>
          <Stack direction="row" alignItems="center" gap={1} sx={{ mb: usePlanner ? 2 : 0 }}>
            <AutoFixHighIcon sx={{ fontSize: 18, color: LG_RED }} />
            <Typography sx={{ fontWeight: 600, color: "#F0F0F0", fontSize: 14 }}>AI Planner</Typography>
            <Box sx={{ flex: 1 }} />
            <FormControlLabel
              control={
                <Switch
                  checked={usePlanner}
                  onChange={(_, v) => setUsePlanner(v)}
                  size="small"
                  sx={{ "& .Mui-checked": { color: LG_RED }, "& .Mui-checked + .MuiSwitch-track": { backgroundColor: LG_RED } }}
                />
              }
              label={<Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.5)" }}>{usePlanner ? "활성" : "비활성"}</Typography>}
              labelPlacement="start"
            />
          </Stack>
          {usePlanner && (
            <Stack spacing={1.5}>
              <TextField
                placeholder="예: 네이버에서 오늘 날씨를 검색해서 결과를 저장해줘"
                multiline
                minRows={3}
                value={plannerPrompt}
                onChange={(e) => setPlannerPrompt(e.target.value)}
                sx={{ "& textarea": { fontSize: 13.5 } }}
              />
              <Box>
                <Button
                  variant="contained"
                  onClick={handlePlannerGenerate}
                  disabled={planning || !plannerPrompt.trim()}
                  startIcon={planning ? <CircularProgress size={14} color="inherit" /> : <AutoFixHighIcon />}
                  size="small"
                >
                  {planning ? "생성 중..." : "작업 계획 생성"}
                </Button>
              </Box>
            </Stack>
          )}
        </SectionCard>
      )}

      {/* Task metadata */}
      <SectionCard>
        <Typography sx={{ fontSize: 11, fontWeight: 600, color: "rgba(255,255,255,0.3)", letterSpacing: "0.1em", textTransform: "uppercase", mb: 1.5 }}>
          작업 정보
        </Typography>
        <Stack spacing={1.5}>
          <TextField label="작업 이름" value={name} onChange={(e) => { setName(e.target.value); markChanged(); }} size="small" />
          <TextField label="작업 설명" value={description} onChange={(e) => { setDescription(e.target.value); markChanged(); }} multiline minRows={2} size="small" />
        </Stack>
      </SectionCard>

      {/* Steps editor */}
      <SectionCard>
        <Typography sx={{ fontSize: 11, fontWeight: 600, color: "rgba(255,255,255,0.3)", letterSpacing: "0.1em", textTransform: "uppercase", mb: 1.5 }}>
          실행 단계 ({steps.length}개)
        </Typography>
        <TaskStepsEditor steps={steps} onChange={handleStepsChange} />
      </SectionCard>

      {/* Live progress */}
      {liveSteps.length > 0 && (
        <Box sx={{ mb: 2 }}>
          <ExecutionProgressPanel
            steps={liveSteps}
            done={execDone}
            finalStatus={finalStatus}
            finalResult={finalResult}
            finalError={finalError}
            onCancel={running ? handleCancel : undefined}
            cancelling={cancelling}
          />
        </Box>
      )}

      {/* Action bar */}
      <Paper
        sx={{
          p: 2,
          background: "rgba(255,255,255,0.02)",
          border: "1px solid rgba(255,255,255,0.07)",
          borderRadius: 2,
        }}
      >
        <Stack spacing={1.5}>
          {/* Row 1: visible toggle + window settings */}
          <Stack direction="row" alignItems="center" gap={2} flexWrap="wrap">
            {/* Visible toggle */}
            <Tooltip
              title={
                visible
                  ? "별도 Chromium 창에서 실행 — 브라우저 작업 과정이 눈에 보입니다"
                  : "백그라운드 실행 — 화면에 아무것도 표시되지 않지만 스크린샷·결과물은 저장됩니다"
              }
            >
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  px: 1.5,
                  py: 0.75,
                  borderRadius: 2,
                  border: `1px solid ${visible ? alpha(LG_RED, 0.3) : "rgba(255,255,255,0.1)"}`,
                  background: visible ? alpha(LG_RED, 0.06) : "rgba(255,255,255,0.02)",
                  cursor: "pointer",
                  transition: "all 0.2s",
                  "&:hover": { background: visible ? alpha(LG_RED, 0.1) : "rgba(255,255,255,0.04)" },
                  flexShrink: 0,
                }}
                onClick={() => setVisible((v) => !v)}
              >
                {visible
                  ? <VisibilityIcon sx={{ fontSize: 16, color: LG_RED }} />
                  : <VisibilityOffIcon sx={{ fontSize: 16, color: "rgba(255,255,255,0.3)" }} />}
                <Switch
                  checked={visible}
                  onChange={(_, v) => setVisible(v)}
                  size="small"
                  onClick={(e) => e.stopPropagation()}
                  sx={{
                    mx: -0.5,
                    "& .Mui-checked": { color: LG_RED },
                    "& .Mui-checked + .MuiSwitch-track": { backgroundColor: LG_RED },
                  }}
                />
                <Typography sx={{ fontSize: 12.5, fontWeight: 600, color: visible ? LG_RED : "rgba(255,255,255,0.3)" }}>
                  {visible ? "화면 표시" : "백그라운드"}
                </Typography>
              </Box>
            </Tooltip>

            {/* Window size / position — only shown when visible=ON */}
            {visible && (
              <Stack direction="row" alignItems="center" gap={2} flexWrap="wrap">
                {/* Size inputs */}
                <Stack direction="row" alignItems="center" gap={1}>
                  <Typography sx={{ fontSize: 11.5, color: "rgba(255,255,255,0.3)", flexShrink: 0 }}>
                    크기
                  </Typography>
                  <TextField
                    size="small"
                    value={windowWidth}
                    onChange={(e) => setWindowWidth(Math.max(400, parseInt(e.target.value) || 1280))}
                    type="number"
                    inputProps={{ min: 400, max: 3840, step: 80 }}
                    sx={{ width: 88, "& input": { fontSize: 13, textAlign: "center", px: 1 } }}
                  />
                  <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.2)" }}>×</Typography>
                  <TextField
                    size="small"
                    value={windowHeight}
                    onChange={(e) => setWindowHeight(Math.max(300, parseInt(e.target.value) || 900))}
                    type="number"
                    inputProps={{ min: 300, max: 2160, step: 80 }}
                    sx={{ width: 88, "& input": { fontSize: 13, textAlign: "center", px: 1 } }}
                  />
                </Stack>

                {/* Position 3×3 grid */}
                <Stack direction="row" alignItems="center" gap={1}>
                  <Typography sx={{ fontSize: 11.5, color: "rgba(255,255,255,0.3)", flexShrink: 0 }}>
                    위치
                  </Typography>
                  <WindowPositionPicker value={windowPosition} onChange={setWindowPosition} />
                </Stack>
              </Stack>
            )}
          </Stack>

          {/* Row 2: action buttons */}
          <Stack direction="row" justifyContent="flex-end" gap={1.5} alignItems="center">
            <Button
              variant="outlined"
              onClick={handleRun}
              disabled={running || steps.length === 0}
              startIcon={running ? <CircularProgress size={15} color="inherit" /> : <PlayArrowIcon />}
              sx={{
                minWidth: 120,
                borderColor: running ? "rgba(255,255,255,0.1)" : alpha(LG_RED, 0.5),
                color: running ? "rgba(255,255,255,0.3)" : LG_RED,
                "&:hover": { borderColor: LG_RED, background: alpha(LG_RED, 0.08) },
              }}
            >
              {running ? "실행 중..." : "작업 실행"}
            </Button>
            <Button
              variant="contained"
              onClick={handleSubmit}
              disabled={!canSubmit}
              startIcon={<SaveIcon />}
              sx={{ minWidth: 120 }}
            >
              {mode === "create" ? "작업 저장" : "작업 수정"}
            </Button>
          </Stack>
        </Stack>
      </Paper>

      {/* Version history dialog */}
      <Dialog open={versionDialogOpen} onClose={() => setVersionDialogOpen(false)} fullWidth maxWidth="md"
        PaperProps={{ sx: { background: "#161616", border: "1px solid rgba(255,255,255,0.1)" } }}
      >
        <DialogTitle sx={{ borderBottom: "1px solid rgba(255,255,255,0.08)", pb: 1.5 }}>
          <Stack direction="row" alignItems="center" gap={1}>
            <Typography fontWeight={700}>버전 이력</Typography>
            <Chip label={task?.name} size="small" sx={{ fontSize: 11, background: "rgba(255,255,255,0.07)" }} />
          </Stack>
        </DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          {task?.versions
            ?.slice()
            .sort((a, b) => b.version - a.version)
            .map((v) => (
              <Accordion
                key={v.version}
                sx={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", mb: 1, borderRadius: "8px !important", "&:before": { display: "none" } }}
              >
                <AccordionSummary expandIcon={<ExpandMoreIcon sx={{ color: "rgba(255,255,255,0.4)" }} />}>
                  <Stack direction="row" alignItems="center" gap={1.5} sx={{ flex: 1, pr: 1 }}>
                    <Chip
                      label={`V${v.version}`}
                      size="small"
                      sx={{ background: alpha(LG_RED, 0.15), color: LG_RED, border: `1px solid ${alpha(LG_RED, 0.3)}`, fontSize: 11 }}
                    />
                    <Typography sx={{ flex: 1, fontSize: 13, color: "rgba(255,255,255,0.6)" }}>
                      {new Date(v.created_at).toLocaleString("ko-KR")}
                    </Typography>
                    <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.3)" }}>
                      {v.steps.length}개 단계
                    </Typography>
                  </Stack>
                </AccordionSummary>
                <AccordionDetails sx={{ pt: 0 }}>
                  <TaskStepsEditor steps={v.steps} onChange={() => {}} readOnly />
                </AccordionDetails>
              </Accordion>
            ))}
        </DialogContent>
        <DialogActions sx={{ borderTop: "1px solid rgba(255,255,255,0.08)", px: 3, py: 1.5 }}>
          <Button onClick={() => setVersionDialogOpen(false)} sx={{ color: "rgba(255,255,255,0.5)" }}>닫기</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
