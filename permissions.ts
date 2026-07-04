export type Role =
  | "admin"
  | "manager"
  | "finance"
  | "cashier"
  | "store_user"
  | "sales_user";

export const ROLES: Record<Role, { label: string; description: string }> = {
  admin: {
    label: "Admin",
    description:
      "Full system access. User management, role assignment, system configuration, warehouse data, inventory, orders, sales, cash collections, financial reports, audit logs, price lists, and master data.",
  },
  manager: {
    label: "Manager",
    description:
      "Dashboard, warehouse performance, inventory levels, stock movements, orders, sales reports, cash collection summaries, customer information, price lists, staff activity reports, and approval functions.",
  },
  finance: {
    label: "Finance",
    description:
      "Cash collections, payments, invoices, accounts receivable, financial reports, customer balances, transaction history, tax information, and sales revenue reports. Limited access to inventory quantities for reconciliation purposes.",
  },
  cashier: {
    label: "Cashier",
    description:
      "Register cash and cheque payments against invoices, view customer information, deposit cheques. Cannot clear, bounce, void payments or access financial reports.",
  },
  store_user: {
    label: "Store User",
    description:
      "Inventory quantities, stock receipts, stock transfers, stock adjustments, warehouse locations, goods issue/receipt transactions, and reorder information. Cannot view sensitive financial data.",
  },
  sales_user: {
    label: "Sales User",
    description:
      "Customer information, product catalog, available stock, price lists, quotations, sales orders, order status, customer order history, and sales performance reports. Cannot access financial reports or system administration functions.",
  },
};

export const ROLE_HIERARCHY: Record<Role, number> = {
  admin: 5,
  manager: 4,
  finance: 3,
  cashier: 2,
  store_user: 2,
  sales_user: 1,
};

export type Permission =
  | "users:manage"
  | "users:view"
  | "users:create"
  | "users:update"
  | "users:delete"
  | "roles:assign"
  | "settings:manage"
  | "settings:view"
  | "settings:update"
  | "dashboard:view"
  | "customers:manage"
  | "customers:view"
  | "customers:create"
  | "customers:update"
  | "customers:delete"
  | "invoices:manage"
  | "invoices:view"
  | "invoices:create"
  | "invoices:update"
  | "invoices:delete"
  | "invoices:void"
  | "payments:manage"
  | "payments:view"
  | "payments:clear"
  | "payments:bounce"
  | "payments:create"
  | "payments:delete"
  | "employees:manage"
  | "employees:view"
  | "employees:create"
  | "employees:update"
  | "employees:delete"
  | "banks:manage"
  | "banks:view"
  | "inventory:manage"
  | "inventory:view"
  | "inventory:adjust"
  | "inventory:price"
  | "orders:manage"
  | "orders:approve"
  | "orders:view"
  | "reports:financial"
  | "reports:sales"
  | "reports:staff"
  | "reports:inventory"
  | "reports:collections"
  | "reports:view"
  | "price-list:view"
  | "price-list:manage"
  | "import:execute"
  | "import:invoices"
  | "master-data:manage"
  | "departments:manage"
  | "audit-logs:view"
  | "stock:receive"
  | "stock:transfer"
  | "stock:adjust"
  | "reorder:view"
  | "catalog:view"
  | "quotations:manage"
  | "order-history:view"
  | "notifications:view"
  | "notifications:delete"
  | "reminders:view"
  | "reminders:create"
  | "reminders:delete"
  | "chat:use"
  | "suppliers:view"
  | "suppliers:manage"
  | "purchase_orders:view"
  | "purchase_orders:manage"
  | "purchase_orders:approve"
  | "purchase_receipts:view"
  | "purchase_receipts:manage";

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  admin: [
    "users:manage",
    "users:view",
    "users:create",
    "users:update",
    "users:delete",
    "roles:assign",
    "settings:manage",
    "settings:view",
    "settings:update",
    "dashboard:view",
    "customers:manage",
    "customers:view",
    "customers:create",
    "customers:update",
    "customers:delete",
    "invoices:manage",
    "invoices:view",
    "invoices:create",
    "invoices:update",
    "invoices:delete",
    "invoices:void",
    "payments:manage",
    "payments:view",
    "payments:create",
    "payments:delete",
    "payments:clear",
    "payments:bounce",
    "employees:manage",
    "employees:view",
    "employees:create",
    "employees:update",
    "employees:delete",
    "banks:manage",
    "banks:view",
    "inventory:manage",
    "inventory:view",
    "inventory:adjust",
    "inventory:price",
    "orders:manage",
    "orders:approve",
    "orders:view",
    "reports:financial",
    "reports:sales",
    "reports:staff",
    "reports:inventory",
    "reports:collections",
    "reports:view",
    "price-list:view",
    "price-list:manage",
    "import:execute",
    "import:invoices",
    "master-data:manage",
    "departments:manage",
    "audit-logs:view",
    "stock:receive",
    "stock:transfer",
    "stock:adjust",
    "reorder:view",
    "catalog:view",
    "quotations:manage",
    "order-history:view",
    "notifications:view",
    "notifications:delete",
    "reminders:view",
    "reminders:create",
    "reminders:delete",
    "chat:use",
    "suppliers:view",
    "suppliers:manage",
    "purchase_orders:view",
    "purchase_orders:manage",
    "purchase_orders:approve",
    "purchase_receipts:view",
    "purchase_receipts:manage",
  ],
  manager: [
    // users:manage/create/update/delete/view and roles:assign removed — admin-only per role guide
    "settings:view",
    // settings:update and settings:manage removed — admin-only per role guide
    "dashboard:view",
    "customers:manage",
    "customers:view",
    "customers:create",
    "customers:update",
    "customers:delete",
    "invoices:manage",
    "invoices:view",
    "invoices:create",
    "invoices:update",
    "invoices:delete",
    "invoices:void",
    "payments:manage",
    "payments:view",
    "payments:create",
    "payments:delete",
    "payments:clear",
    "payments:bounce",
    "employees:manage",
    "employees:view",
    "employees:create",
    "employees:update",
    "employees:delete",
    "banks:manage",
    "banks:view",
    "inventory:manage",
    "inventory:view",
    "inventory:adjust",
    "inventory:price",
    "orders:manage",
    "orders:approve",
    "orders:view",
    "reports:financial",
    "reports:sales",
    "reports:staff",
    "reports:inventory",
    "reports:collections",
    "reports:view",
    "price-list:view",
    "price-list:manage",
    "import:execute",
    "import:invoices",
    "master-data:manage",
    "departments:manage",
    "audit-logs:view",
    "stock:receive",
    "stock:transfer",
    "stock:adjust",
    "reorder:view",
    "catalog:view",
    "quotations:manage",
    "order-history:view",
    "notifications:view",
    "notifications:delete",
    "reminders:view",
    "reminders:create",
    "reminders:delete",
    "chat:use",
    "suppliers:view",
    "suppliers:manage",
    "purchase_orders:view",
    "purchase_orders:manage",
    "purchase_orders:approve",
    "purchase_receipts:view",
    "purchase_receipts:manage",
  ],
  finance: [
    "dashboard:view",
    "customers:view",
    "invoices:view",
    "invoices:manage",
    "invoices:update",
    "payments:manage",
    "payments:view",
    "payments:create",
    "payments:delete",
    "payments:clear",
    "payments:bounce",
    "banks:view",
    "inventory:view",
    "orders:view",
    "orders:approve",
    "reports:financial",
    "reports:sales",
    "reports:collections",
    "reports:view",
    "import:execute",
    "import:invoices",
    "notifications:view",
    "reminders:view",
    "reminders:create",
    "chat:use",
    "suppliers:view",
    "purchase_orders:view",
    "purchase_receipts:view",
  ],
  cashier: [
    "dashboard:view",
    "customers:view",
    "orders:view",
    "orders:approve",
    "invoices:view",
    "payments:view",
    "payments:create",
    "payments:delete",
    // payments:clear and payments:bounce removed — cashier deposits only, cannot clear/bounce per role guide
    "banks:view",
    "notifications:view",
    "reminders:view",
    "chat:use",
  ],
  store_user: [
    "inventory:view",
    "inventory:manage",
    "inventory:adjust",
    "orders:view",
    "orders:manage",
    "stock:receive",
    "stock:transfer",
    "stock:adjust",
    "reorder:view",
    "catalog:view",
    "reports:inventory",
    "reports:view",
    "price-list:view",
    "notifications:view",
    "chat:use",
    "suppliers:view",
    "purchase_orders:view",
    "purchase_receipts:manage",
  ],
  sales_user: [
    "customers:view",
    "customers:create",
    "customers:update",
    "invoices:view",
    "orders:manage",
    "orders:view",
    "inventory:view",
    // inventory:manage removed — sales users view stock details only, cannot create/edit/delete products
    "reports:sales",
    "reports:view",
    "price-list:view",
    "catalog:view",
    "quotations:manage",
    "order-history:view",
    "dashboard:view",
    "notifications:view",
    "reminders:view",
    "chat:use",
    "suppliers:view",
    "purchase_orders:view",
    "purchase_orders:manage",
  ],
};

export function hasPermission(role: string, permission: Permission): boolean {
  const normalizedRole = role?.toLowerCase() as Role;
  const perms = ROLE_PERMISSIONS[normalizedRole];
  if (!perms) return false;
  return perms.includes(permission);
}
