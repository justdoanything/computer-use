import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Chip, Paper, Stack, Tooltip, Typography, alpha } from "@mui/material";
import HistoryIcon from "@mui/icons-material/History";
import ScienceIcon from "@mui/icons-material/Science";
import { DataGrid, GridColDef } from "@mui/x-data-grid";
import { listExecutions } from "../api/executions";
import type { ExecutionItem } from "../types";

const LG_RED = "#A50034";

const statusStyle = (s: string) => {
  if (s === "success") return { label: "성공", color: "#22C55E", bg: "rgba(34,197,94,0.1)", border: "rgba(34,197,94,0.25)" };
  if (s === "failed") return { label: "실패", color: "#FF4D4D", bg: "rgba(255,77,77,0.1)", border: "rgba(255,77,77,0.25)" };
  return { label: s, color: "#9CA3AF", bg: "rgba(156,163,175,0.1)", border: "rgba(156,163,175,0.2)" };
};

export default function HistoryListPage() {
  const [rows, setRows] = useState<ExecutionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    listExecutions().then(setRows).finally(() => setLoading(false));
  }, []);

  const successCount = rows.filter((r) => r.status === "success").length;
  const failCount = rows.filter((r) => r.status === "failed").length;

  const columns: GridColDef<ExecutionItem>[] = [
    {
      field: "id",
      headerName: "실행 ID",
      width: 80,
      renderCell: (p) => (
        <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.3)", fontFamily: "monospace" }}>
          #{p.value}
        </Typography>
      ),
    },
    {
      field: "task_id",
      headerName: "작업 ID",
      width: 110,
      renderCell: (p) =>
        p.value != null ? (
          <Chip
            label={`#${p.value}`}
            size="small"
            sx={{
              fontSize: 11,
              height: 22,
              fontFamily: "monospace",
              fontWeight: 600,
              background: alpha(LG_RED, 0.1),
              color: "#CC003F",
              border: `1px solid ${alpha(LG_RED, 0.25)}`,
            }}
          />
        ) : (
          <Tooltip title="작업으로 저장하기 전에 실행한 임시 실행입니다" placement="top">
            <Chip
              icon={<ScienceIcon sx={{ fontSize: "13px !important" }} />}
              label="실행 검증"
              size="small"
              sx={{
                fontSize: 11,
                height: 22,
                fontWeight: 600,
                background: "rgba(251,191,36,0.1)",
                color: "#FBBF24",
                border: "1px solid rgba(251,191,36,0.25)",
                "& .MuiChip-icon": { color: "#FBBF24", ml: 0.5 },
              }}
            />
          </Tooltip>
        ),
    },
    {
      field: "task_name",
      headerName: "작업 이름",
      flex: 1.5,
      renderCell: (p) => (
        <Typography sx={{ fontSize: 13.5, fontWeight: 600, color: "#F0F0F0" }}>
          {p.value}
        </Typography>
      ),
    },
    {
      field: "task_version",
      headerName: "버전",
      width: 80,
      valueGetter: (_v, row) => row.task_version ? `V${row.task_version}` : "-",
      renderCell: (p) => (
        <Chip
          label={p.value}
          size="small"
          sx={{
            fontSize: 11,
            height: 22,
            background: "rgba(255,255,255,0.07)",
            color: "rgba(255,255,255,0.5)",
            border: "1px solid rgba(255,255,255,0.1)",
          }}
        />
      ),
    },
    {
      field: "status",
      headerName: "상태",
      width: 120,
      renderCell: (p) => {
        const st = statusStyle(p.value);
        return (
          <Chip
            label={st.label}
            size="small"
            sx={{
              fontSize: 11,
              height: 22,
              fontWeight: 600,
              background: st.bg,
              color: st.color,
              border: `1px solid ${st.border}`,
            }}
          />
        );
      },
    },
    {
      field: "started_at",
      headerName: "시작",
      width: 175,
      renderCell: (p) => (
        <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>
          {p.value ? new Date(p.value).toLocaleString("ko-KR") : ""}
        </Typography>
      ),
    },
    {
      field: "finished_at",
      headerName: "종료",
      width: 175,
      renderCell: (p) => (
        <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>
          {p.value ? new Date(p.value).toLocaleString("ko-KR") : "—"}
        </Typography>
      ),
    },
  ];

  return (
    <Box>
      {/* Page header */}
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 3 }}>
        <Box>
          <Stack direction="row" alignItems="center" gap={1.5} sx={{ mb: 0.5 }}>
            <Box
              sx={{
                p: 0.75,
                borderRadius: "8px",
                background: alpha(LG_RED, 0.15),
                border: `1px solid ${alpha(LG_RED, 0.25)}`,
                display: "flex",
              }}
            >
              <HistoryIcon sx={{ fontSize: 18, color: LG_RED }} />
            </Box>
            <Typography variant="h5" sx={{ color: "#fff" }}>
              실행 이력
            </Typography>
          </Stack>
          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.35)", pl: 0.5 }}>
            작업 실행 결과 및 로그를 확인합니다
          </Typography>
        </Box>
      </Stack>

      {/* Stats */}
      <Stack direction="row" gap={2} sx={{ mb: 2.5 }}>
        {[
          { label: "전체", value: rows.length, color: "#fff" },
          { label: "성공", value: successCount, color: "#22C55E" },
          { label: "실패", value: failCount, color: "#FF4D4D" },
        ].map((stat) => (
          <Paper
            key={stat.label}
            sx={{
              px: 2.5,
              py: 1.5,
              background: "rgba(255,255,255,0.03)",
              border: "1px solid rgba(255,255,255,0.07)",
              borderRadius: 2,
              minWidth: 100,
            }}
          >
            <Typography sx={{ fontSize: 11, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
              {stat.label}
            </Typography>
            <Typography sx={{ fontSize: 22, fontWeight: 700, color: stat.color, lineHeight: 1.3 }}>
              {stat.value}
            </Typography>
          </Paper>
        ))}
      </Stack>

      {/* Table */}
      <Paper
        sx={{
          height: 520,
          background: "#161616",
          border: "1px solid rgba(255,255,255,0.07)",
          borderRadius: 2,
          overflow: "hidden",
        }}
      >
        <DataGrid
          rows={rows}
          columns={columns}
          loading={loading}
          onRowClick={(p) => navigate(`/history/${p.row.id}`)}
          disableRowSelectionOnClick
          sx={{
            border: "none",
            "& .MuiDataGrid-columnHeaders": {
              background: "rgba(255,255,255,0.03)",
              borderBottom: "1px solid rgba(255,255,255,0.08)",
            },
            "& .MuiDataGrid-row:hover": { background: "rgba(255,255,255,0.04)" },
            "& .MuiDataGrid-cell:focus, & .MuiDataGrid-columnHeader:focus": { outline: "none" },
          }}
        />
      </Paper>
    </Box>
  );
}
