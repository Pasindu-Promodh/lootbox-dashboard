import {
  Box,
  Typography,
  Button,
  TextField,
  IconButton,
  Tooltip,
  Snackbar,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  CircularProgress,
  Chip,
  Menu,
  MenuItem,
  ListItemIcon,
  ListItemText,
  Divider,
} from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import DeleteIcon from "@mui/icons-material/Delete";
import StarIcon from "@mui/icons-material/Star";
import StarBorderIcon from "@mui/icons-material/StarBorder";
import InventoryIcon from "@mui/icons-material/Inventory";
import Inventory2Icon from "@mui/icons-material/Inventory2";
import LoyaltyIcon from "@mui/icons-material/Loyalty";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import ChecklistIcon from "@mui/icons-material/Checklist";
import VisibilityIcon from "@mui/icons-material/Visibility";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOff";
import {
  DataGrid,
  type GridColDef,
  type GridRowSelectionModel,
} from "@mui/x-data-grid";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  getAllProducts,
  type Product,
} from "../services/products";
import { deleteProduct, bulkUpdateProducts } from "../services/productsCrud";

const calcDiscountFromPrices = (pre: number, price: number) =>
  pre ? Math.round(((pre - price) / pre) * 100) : 0;

type StockFilter = "in_stock" | "out_of_stock" | "on_sale" | "featured" | "hidden";

const STOCK_FILTERS: { key: StockFilter; label: string }[] = [
  { key: "in_stock", label: "In Stock" },
  { key: "out_of_stock", label: "Out of Stock" },
  { key: "on_sale", label: "On Sale" },
  { key: "featured", label: "Featured" },
  { key: "hidden", label: "Hidden" },
];

export default function ProductsPage() {
  const navigate = useNavigate();
  const { canManage } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState(false);

  // Single delete state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Multi-select & bulk delete state
  const [selectionModel, setSelectionModel] = useState<GridRowSelectionModel>({
    type: "include",
    ids: new Set(),
  });
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // Stock/sale/featured filter chips — multiple can be active at once (AND'd together)
  const [activeFilters, setActiveFilters] = useState<Set<StockFilter>>(new Set());

  // Bulk flag-update menu ("mark selected as...")
  const [bulkActionAnchor, setBulkActionAnchor] = useState<null | HTMLElement>(null);
  const [bulkUpdating, setBulkUpdating] = useState(false);

  // Manual refresh / reload after edits (initial load happens below).
  const loadProducts = useCallback(async () => {
    setLoading(true);
    setProducts(await getAllProducts());
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    getAllProducts().then((data) => {
      if (cancelled) return;
      setProducts(data);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleFilter = (key: StockFilter) => {
    setActiveFilters((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return products.filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.sub_category.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q);

      if (!matchesSearch) return false;

      if (activeFilters.has("in_stock") && !p.in_stock) return false;
      if (activeFilters.has("out_of_stock") && p.in_stock) return false;
      if (activeFilters.has("on_sale") && !p.on_sale) return false;
      if (activeFilters.has("featured") && !p.featured) return false;
      if (activeFilters.has("hidden") && !p.hidden) return false;

      return true;
    });
  }, [products, search, activeFilters]);

  const selectedIds: string[] =
    selectionModel.type === "include"
      ? Array.from(selectionModel.ids as Set<string>)
      : filtered
          .map((p) => p.id)
          .filter((id) => !(selectionModel.ids as Set<string>).has(id));

  // ── Single delete ──────────────────────────────────────────
  const handleDeleteClick = (product: Product) => {
    setProductToDelete(product);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (!productToDelete) return;
    setDeleting(true);
    const success = await deleteProduct(productToDelete.id);
    setDeleting(false);
    if (success) {
      loadProducts();
    } else {
      alert("Failed to delete product");
    }
    setDeleteDialogOpen(false);
    setProductToDelete(null);
  };

  const cancelDelete = () => {
    setDeleteDialogOpen(false);
    setProductToDelete(null);
  };

  // ── Bulk delete ────────────────────────────────────────────
  const handleBulkDeleteClick = () => {
    if (selectedIds.length === 0) return;
    setBulkDeleteDialogOpen(true);
  };

  const confirmBulkDelete = async () => {
    setBulkDeleting(true);
    const results = await Promise.all(
      selectedIds.map((id) => deleteProduct(id)),
    );
    setBulkDeleting(false);

    const failed = results.filter((r) => !r).length;
    if (failed > 0) {
      alert(`${failed} product(s) could not be deleted.`);
    }

    setSelectionModel({ type: "include", ids: new Set() });
    setBulkDeleteDialogOpen(false);
    loadProducts();
  };

  const cancelBulkDelete = () => {
    setBulkDeleteDialogOpen(false);
  };

  // ── Bulk flag update (in stock / out of stock / sale / featured / hidden) ───
  const handleBulkFlagUpdate = async (
    updates: Partial<Pick<Product, "in_stock" | "on_sale" | "featured" | "hidden">>
  ) => {
    setBulkActionAnchor(null);
    if (selectedIds.length === 0) return;
    setBulkUpdating(true);
    const success = await bulkUpdateProducts(selectedIds, updates);
    setBulkUpdating(false);
    if (!success) {
      alert("Failed to update some or all selected products.");
    }
    setSelectionModel({ type: "include", ids: new Set() });
    loadProducts();
  };

  const selectedCount = selectedIds.length;
  const columns: GridColDef[] = [
    {
      field: "images",
      headerName: "",
      width: 70,
      sortable: false,
      renderCell: (params) => {
        const img = params.value?.[0]?.thumb || params.value?.[0]?.main;
        return (
          <Box
            width={40}
            height={40}
            borderRadius={1}
            overflow="hidden"
            bgcolor="#e2e8f0"
          >
            {img && (
              <img
                src={img}
                alt=""
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            )}
          </Box>
        );
      },
    },
    {
      field: "id",
      headerName: "ID",
      width: 130,
      renderCell: (params) => (
        <Box
          display="flex"
          alignItems="center"
          gap={0.5}
          sx={{ cursor: "pointer" }}
          onClick={() => {
            navigator.clipboard.writeText(params.value);
            setCopied(true);
          }}
        >
          <Typography fontWeight={500} title={params.value}>
            {params.value.slice(0, 8)}
          </Typography>
          <Tooltip title="Copy ID">
            <ContentCopyIcon sx={{ fontSize: 16 }} />
          </Tooltip>
        </Box>
      ),
    },
    { field: "name", headerName: "Name", flex: 1, minWidth: 160 },
    { field: "category", headerName: "Category", width: 150 },
    { field: "sub_category", headerName: "Sub Category", width: 150 },
    {
      field: "original_price",
      headerName: "Original",
      width: 80,
      renderCell: (params) => (
        <Typography sx={{ textAlign: "right", flex: 1 }}>
          {params.value}
        </Typography>
      ),
    },
    {
      field: "price",
      headerName: "Price",
      width: 140,
      renderCell: (params) => (
        <Box sx={{ flex: 1, justifyContent: "space-between", display: "flex" }}>
          {params.row.on_sale && (
            <Tooltip title="Pre-discount price">
              <Typography
                sx={{
                  flex: 1,
                  textAlign: "right",
                  textDecoration: "line-through",
                }}
              >
                {params.row.pre_discount_price}
              </Typography>
            </Tooltip>
          )}
          <Typography sx={{ flex: 1, textAlign: "right" }} fontWeight={600}>
            {params.value}
          </Typography>
        </Box>
      ),
    },
    {
      field: "discount",
      headerName: "Discount",
      width: 80,
      renderCell: (params) => (
        <Typography sx={{ flex: 1, textAlign: "right" }}>
          {params.row.on_sale
            ? `${calcDiscountFromPrices(params.row.pre_discount_price, params.row.price)}%`
            : "—"}
        </Typography>
      ),
    },
    {
      field: "stock",
      headerName: "Stock",
      width: 60,
      renderCell: (params) => (
        <Typography
          sx={{ flex: 1, textAlign: "right" }}
          color={params.value === 0 ? "error" : undefined}
        >
          {params.value ?? "—"}
        </Typography>
      ),
    },
    {
      field: "sold_count",
      headerName: "Sold",
      width: 50,
      renderCell: (params) => (
        <Typography sx={{ flex: 1, textAlign: "right" }}>
          {params.value}
        </Typography>
      ),
    },
    {
      field: "status",
      headerName: "Status",
      width: 130,
      sortable: false,
      renderCell: (params) => (
        <Box display="flex" width="100%">
          <Box
            sx={{
              flex: 1,
              alignItems: "center",
              display: "flex",
              justifyContent: "center",
            }}
          >
            {params.row.featured && (
              <Tooltip title="Featured">
                <StarIcon color="warning" />
              </Tooltip>
            )}
          </Box>
          <Box
            sx={{
              flex: 1,
              alignItems: "center",
              display: "flex",
              justifyContent: "center",
            }}
          >
            {params.row.in_stock && (
              <Tooltip title="In stock">
                <InventoryIcon color="success" />
              </Tooltip>
            )}
          </Box>
          <Box
            sx={{
              flex: 1,
              alignItems: "center",
              display: "flex",
              justifyContent: "center",
            }}
          >
            {params.row.on_sale && (
              <Tooltip title="On sale">
                <LoyaltyIcon color="error" />
              </Tooltip>
            )}
          </Box>
          <Box
            sx={{
              flex: 1,
              alignItems: "center",
              display: "flex",
              justifyContent: "center",
            }}
          >
            {params.row.hidden && (
              <Tooltip title="Hidden from shop">
                <VisibilityOffIcon color="action" />
              </Tooltip>
            )}
          </Box>
        </Box>
      ),
    },
    {
      field: "actions",
      headerName: "Actions",
      width: 100,
      sortable: false,
      renderCell: (params) => (
        <Box display="flex" width="100%">
          <Box
            sx={{
              flex: 1,
              alignItems: "center",
              display: "flex",
              justifyContent: "center",
            }}
          >
            <Tooltip title={canManage ? "Edit" : "Read-only access"}>
              <span>
                <IconButton
                  disabled={!canManage}
                  onClick={() => navigate(`/products/${params.row.id}`)}
                >
                  <EditIcon />
                </IconButton>
              </span>
            </Tooltip>
          </Box>
          <Box
            sx={{
              flex: 1,
              alignItems: "center",
              display: "flex",
              justifyContent: "center",
            }}
          >
            <Tooltip title={canManage ? "Delete" : "Read-only access"}>
              <span>
                <IconButton disabled={!canManage} onClick={() => handleDeleteClick(params.row)}>
                  <DeleteIcon color={canManage ? "error" : "disabled"} />
                </IconButton>
              </span>
            </Tooltip>
          </Box>
        </Box>
      ),
    },
  ];

  return (
    <Box width="100%" minHeight="100vh" bgcolor="#f8fafc">
      {/* Header */}
      <Box
        px={{ xs: 2, sm: 4 }}
        py={2}
        display="flex"
        justifyContent="space-between"
        alignItems="center"
        bgcolor="#fff"
        boxShadow="0 1px 8px rgba(0,0,0,0.05)"
      >
        <Box>
          <Typography fontSize={20} fontWeight={600}>
            Products
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Manage your product catalog
          </Typography>
        </Box>

        <Box display="flex" alignItems="center" gap={2}>
          {canManage && (
            <>
              <Button variant="outlined" onClick={() => navigate("/products/new")}>
                Add Product
              </Button>
              <Button
                variant="outlined"
                onClick={() => navigate("/products/bulk-import")}
              >
                Add Bulk
              </Button>
            </>
          )}
          <Button variant="outlined" onClick={loadProducts}>
            Refresh
          </Button>
          <Button variant="outlined" onClick={() => navigate("/dashboard")}>
            Back
          </Button>
        </Box>
      </Box>

      {/* Content */}
      <Box px={{ xs: 2, sm: 4 }} py={4}>
        {/* Search + Bulk action bar */}
        <Box mb={2} display="flex" alignItems="center" gap={2} flexWrap="wrap">
          <TextField
            size="small"
            placeholder="Search products…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ maxWidth: 360, flex: 1 }}
          />

          {/* Bulk action bar — only visible when rows are selected */}
          {selectedCount > 0 && (
            <Box display="flex" alignItems="center" gap={1}>
              <Chip
                label={`${selectedCount} selected`}
                size="small"
                color="primary"
                variant="outlined"
              />
              <Button
                variant="outlined"
                startIcon={<ChecklistIcon />}
                disabled={bulkUpdating}
                onClick={(e) => setBulkActionAnchor(e.currentTarget)}
              >
                {bulkUpdating ? "Updating…" : "Set Status"}
              </Button>
              <Button
                variant="contained"
                color="error"
                startIcon={<DeleteIcon />}
                onClick={handleBulkDeleteClick}
              >
                Delete Selected
              </Button>
              <Button
                variant="outlined"
                size="small"
                onClick={() =>
                  setSelectionModel({ type: "include", ids: new Set() })
                }
              >
                Clear
              </Button>
            </Box>
          )}
        </Box>

        {/* Filter chips */}
        <Box mb={3} display="flex" alignItems="center" gap={1} flexWrap="wrap">
          <Typography variant="body2" color="text.secondary" mr={0.5}>
            Filter:
          </Typography>
          {STOCK_FILTERS.map(({ key, label }) => {
            const active = activeFilters.has(key);
            return (
              <Chip
                key={key}
                label={label}
                size="small"
                clickable
                onClick={() => toggleFilter(key)}
                color={active ? "primary" : "default"}
                variant={active ? "filled" : "outlined"}
              />
            );
          })}
          {activeFilters.size > 0 && (
            <Button size="small" onClick={() => setActiveFilters(new Set())}>
              Clear filters
            </Button>
          )}
        </Box>

        {/* Bulk "Set Status" menu */}
        <Menu
          anchorEl={bulkActionAnchor}
          open={Boolean(bulkActionAnchor)}
          onClose={() => setBulkActionAnchor(null)}
        >
          <MenuItem onClick={() => handleBulkFlagUpdate({ in_stock: true })}>
            <ListItemIcon><InventoryIcon fontSize="small" color="success" /></ListItemIcon>
            <ListItemText>Mark In Stock</ListItemText>
          </MenuItem>
          <MenuItem onClick={() => handleBulkFlagUpdate({ in_stock: false })}>
            <ListItemIcon><Inventory2Icon fontSize="small" /></ListItemIcon>
            <ListItemText>Mark Out of Stock</ListItemText>
          </MenuItem>
          <Divider />
          <MenuItem onClick={() => handleBulkFlagUpdate({ on_sale: true })}>
            <ListItemIcon><LoyaltyIcon fontSize="small" color="error" /></ListItemIcon>
            <ListItemText>Mark On Sale</ListItemText>
          </MenuItem>
          <MenuItem onClick={() => handleBulkFlagUpdate({ on_sale: false })}>
            <ListItemIcon><LoyaltyIcon fontSize="small" /></ListItemIcon>
            <ListItemText>Remove On Sale</ListItemText>
          </MenuItem>
          <Divider />
          <MenuItem onClick={() => handleBulkFlagUpdate({ featured: true })}>
            <ListItemIcon><StarIcon fontSize="small" color="warning" /></ListItemIcon>
            <ListItemText>Mark Featured</ListItemText>
          </MenuItem>
          <MenuItem onClick={() => handleBulkFlagUpdate({ featured: false })}>
            <ListItemIcon><StarBorderIcon fontSize="small" /></ListItemIcon>
            <ListItemText>Remove Featured</ListItemText>
          </MenuItem>
          <Divider />
          <MenuItem onClick={() => handleBulkFlagUpdate({ hidden: true })}>
            <ListItemIcon><VisibilityOffIcon fontSize="small" /></ListItemIcon>
            <ListItemText>Hide from Shop</ListItemText>
          </MenuItem>
          <MenuItem onClick={() => handleBulkFlagUpdate({ hidden: false })}>
            <ListItemIcon><VisibilityIcon fontSize="small" color="success" /></ListItemIcon>
            <ListItemText>Show in Shop</ListItemText>
          </MenuItem>
        </Menu>

        {/* Data Grid */}
        <Box height={700}>
          <DataGrid
            rows={filtered}
            columns={columns}
            getRowId={(row) => row.id}
            loading={loading}
            pageSizeOptions={[10, 25, 50, 100]}
            initialState={{
              pagination: { paginationModel: { pageSize: 10, page: 0 } },
            }}
            // ── Multi-select ──────────────────────────────────
            checkboxSelection={canManage}
            disableRowSelectionOnClick
            rowSelectionModel={selectionModel}
            onRowSelectionModelChange={(newModel) =>
              setSelectionModel(newModel)
            }
            // ─────────────────────────────────────────────────
            sx={{
              backgroundColor: "#fff",
              borderRadius: 2,
              "& .MuiDataGrid-columnHeaders": {
                backgroundColor: "#f1f5f9",
                fontWeight: 600,
              },
              "& .MuiDataGrid-cell": {
                display: "flex",
                alignItems: "center",
              },
            }}
          />
        </Box>
      </Box>

      {/* ── Single delete dialog ── */}
      <Dialog open={deleteDialogOpen} onClose={cancelDelete}>
        <DialogTitle>Delete Product</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Are you sure you want to delete{" "}
            <strong>{productToDelete?.name}</strong>? This action cannot be
            undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={cancelDelete} disabled={deleting}>
            Cancel
          </Button>
          <Button
            color="error"
            onClick={confirmDelete}
            disabled={deleting}
            startIcon={deleting && <CircularProgress size={16} />}
          >
            {deleting ? "Deleting..." : "Delete"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Bulk delete dialog ── */}
      <Dialog open={bulkDeleteDialogOpen} onClose={cancelBulkDelete}>
        <DialogTitle>Delete {selectedCount} Products</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Are you sure you want to delete{" "}
            <strong>
              {selectedCount} product{selectedCount !== 1 ? "s" : ""}
            </strong>
            ? This action cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={cancelBulkDelete} disabled={bulkDeleting}>
            Cancel
          </Button>
          <Button
            color="error"
            onClick={confirmBulkDelete}
            disabled={bulkDeleting}
            startIcon={bulkDeleting && <CircularProgress size={16} />}
          >
            {bulkDeleting ? "Deleting..." : `Delete ${selectedCount}`}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Copy feedback */}
      <Snackbar
        open={copied}
        autoHideDuration={1500}
        onClose={() => setCopied(false)}
        message="Product ID copied"
      />
    </Box>
  );
}
