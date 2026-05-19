import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Box,
  Button,
  Chip,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
  alpha,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import { DataGrid, GridColDef } from "@mui/x-data-grid";
import { listTasks, deleteTask } from "../api/tasks";
import type { TaskListItem } from "../types";

const LG_RED = "#A50034";

export default function TaskListPage() {
  const [rows, setRows] = useState<TaskListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const load = async () => {
    setLoading(true);
    try { setRows(await listTasks()); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const handleDelete = async (id: number) => {
    if (!confirm("정말 삭제하시겠습니까?")) return;
    await deleteTask(id);
    await load();
  };

  const columns: GridColDef<TaskListItem>[] = [
    {
      field: "id",
      headerName: "ID",
      width: 70,
      renderCell: (p) => (
        <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.3)", fontFamily: "monospace" }}>
          #{p.value}
        </Typography>
      ),
    },
    {
      field: "name",
      headerName: "작업 이름",
      flex: 1.2,
      renderCell: (p) => (
        <Stack direction="row" alignItems="center" gap={1}>
          <Box
            sx={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              background: `linear-gradient(135deg, ${LG_RED}, #FF4D75)`,
              flexShrink: 0,
            }}
          />
          <Typography sx={{ fontSize: 13.5, fontWeight: 600, color: "#F0F0F0" }}>
            {p.value}
          </Typography>
        </Stack>
      ),
    },
    {
      field: "description",
      headerName: "설명",
      flex: 2,
      renderCell: (p) => (
        <Typography sx={{ fontSize: 12.5, color: "rgba(255,255,255,0.45)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {p.value || "—"}
        </Typography>
      ),
    },
    {
      field: "current_version",
      headerName: "버전",
      width: 90,
      renderCell: (p) => (
        <Chip
          label={`V${p.value}`}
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
      field: "updated_at",
      headerName: "수정일",
      width: 170,
      valueFormatter: (v: any) => v ? new Date(v).toLocaleString("ko-KR") : "",
      renderCell: (p) => (
        <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.3)" }}>
          {p.value ? new Date(p.value).toLocaleString("ko-KR") : ""}
        </Typography>
      ),
    },
    {
      field: "actions",
      headerName: "액션",
      width: 80,
      sortable: false,
      renderCell: (params) => (
        <Stack direction="row" gap={0.5}>
          <Tooltip title="실행">
            <IconButton
              size="small"
              sx={{ color: "rgba(15, 220, 32, 0.3)", "&:hover": { color: LG_RED } }}
              onClick={(e) => { e.stopPropagation(); navigate(`/tasks/${params.row.id}`); }}
            >
              <PlayArrowIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="삭제">
            <IconButton
              size="small"
              sx={{ color: "rgba(255,255,255,0.3)", "&:hover": { color: "#FF4D4D" } }}
              onClick={(e) => { e.stopPropagation(); handleDelete(params.row.id); }}
            >
              <DeleteOutlineIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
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
              <AutoAwesomeIcon sx={{ fontSize: 18, color: LG_RED }} />
            </Box>
            <Typography variant="h5" sx={{ color: "#fff" }}>
              작업 실행
            </Typography>
          </Stack>
          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.35)", pl: 0.5 }}>
            저장된 자동화 작업을 관리하고 실행합니다
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => navigate("/tasks/new")}
          sx={{ height: 40 }}
        >
          새 작업 생성
        </Button>
      </Stack>

      {/* Stats bar */}
      <Stack direction="row" gap={2} sx={{ mb: 2.5 }}>
        {[
          { label: "전체 작업", value: rows.length },
        ].map((stat) => (
          <Paper
            key={stat.label}
            sx={{
              px: 2.5,
              py: 1.5,
              background: "rgba(255,255,255,0.03)",
              border: "1px solid rgba(255,255,255,0.07)",
              borderRadius: 2,
            }}
          >
            <Typography sx={{ fontSize: 11, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
              {stat.label}
            </Typography>
            <Typography sx={{ fontSize: 22, fontWeight: 700, color: "#fff", lineHeight: 1.3 }}>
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
          onRowClick={(p) => navigate(`/tasks/${p.row.id}`)}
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
