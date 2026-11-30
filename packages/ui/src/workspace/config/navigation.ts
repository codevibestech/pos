import {
  type LucideIcon,
  LayoutDashboard,
  Users,
  Package,
  Tag,
  ShoppingCart,
  BarChart3,
  Landmark,
  FileText,
  Receipt,
  CreditCard,
  Monitor,
  PanelsTopLeft,
  ClipboardCheck,
  ShoppingBag,
  UserPlus,
  PackagePlus,
  FileDown,
  FileUp,
  Truck,
  RotateCcw,
  ReceiptText,
  FileClock,
  FilePlus,
  Settings,
  User,
  Briefcase,
  FileCog,
  Printer,
  UserCog,
  BellRing,
  FileSpreadsheet,
  BadgeIndianRupee,
  Gift,
  HelpCircle,
} from "lucide-react";

export type NavChild = {
  label: string;
  path: string;
};

export type NavItem = {
  label: string;
  path: string;
  icon: LucideIcon;
  children?: NavChild[];
};

export type NavSection = {
  heading?: string;
  items: NavItem[];
};

export const SETTINGS_HOME = '/app/settings/company'
export const CREATE_BUSINESS_PARAM = 'createBusiness'
export const CREATE_BUSINESS_PATH = `${SETTINGS_HOME}?${CREATE_BUSINESS_PARAM}=1`

export const MAIN_NAV: NavSection[] = [
  {
    heading: "General",
    items: [
      { label: "Dashboard", path: "/app/dashboard", icon: LayoutDashboard },
      {
        label: "Parties",
        path: "/app/parties",
        icon: Users,
        children: [{ label: "All Parties", path: "/app/parties" }],
      },
      {
        label: "Items",
        path: "/app/items",
        icon: Package,
        children: [
          { label: "Inventory", path: "/app/items" },
          { label: "Godown (Warehouse)", path: "/app/items/godowns" },
        ],
      },
      {
        label: "Sales",
        path: "/app/sales",
        icon: Tag,
        children: [
          { label: "Sales Invoices", path: "/app/sales/invoices" },
          { label: "Quotation / Estimate", path: "/app/sales/quotations" },
          { label: "Payment In", path: "/app/sales/payment-in" },
          { label: "Sales Return", path: "/app/sales/returns" },
          { label: "Credit Note", path: "/app/sales/credit-notes" },
          { label: "Delivery Challan", path: "/app/sales/delivery-challans" },
          { label: "Proforma Invoice", path: "/app/sales/proforma-invoices" },
        ],
      },
      { label: "Purchases", path: "/app/purchases", icon: ShoppingCart },
      { label: "Reports", path: "/app/reports", icon: BarChart3 },
    ],
  },
  {
    heading: "Accounting Solutions",
    items: [
      { label: "Cash & Bank", path: "/app/cash-bank", icon: Landmark },
      { label: "E-Invoicing", path: "/app/e-invoicing", icon: FileText },
      { label: "Automated Bills", path: "/app/automated-bills", icon: Receipt },
      { label: "Expenses", path: "/app/expenses", icon: CreditCard },
      { label: "POS Billing", path: "/app/pos-billing", icon: Monitor },
    ],
  },
  {
    heading: "Business Tools",
    items: [
      {
        label: "Utilities",
        path: "/app/utilities",
        icon: PanelsTopLeft,
        children: [{ label: "Task Assignment", path: "/app/utilities/task-assignment" }],
      },
      {
        label: "Staff Management",
        path: "/app/staff-management",
        icon: ClipboardCheck,
        children: [
          { label: "Attendance & Payroll", path: "/app/staff-attendance-payroll" },
          { label: "Manage Users", path: "/app/manage-users" },
        ],
      },
      { label: "Online Orders", path: "/app/home/vouchers/online_orders", icon: ShoppingBag },
    ],
  },
];

export const CREATE_MENU: NavSection[] = [
  {
    heading: "General",
    items: [
      { label: "Create Party", path: "/app/parties/new", icon: UserPlus },
      { label: "Create Item", path: "/app/items/new", icon: PackagePlus },
    ],
  },
  {
    heading: "Sales Transactions",
    items: [
      { label: "Quotation", path: "/app/sales/quotations/new", icon: ReceiptText },
      { label: "Payment In", path: "/app/sales/payment-in/new", icon: FileDown },
      { label: "Sales Return", path: "/app/sales/returns/new", icon: RotateCcw },
      { label: "Credit Note", path: "/app/sales/credit-notes/new", icon: FileText },
      { label: "Delivery Challan", path: "/app/sales/delivery-challans/new", icon: Truck },
      { label: "Proforma Invoice", path: "/app/sales/proforma-invoices/new", icon: FileClock },
    ],
  },
  {
    heading: "Purchase Transactions",
    items: [
      { label: "Purchase", path: "/app/purchases/new", icon: ShoppingCart },
      { label: "Payment Out", path: "/app/purchases/payment-out/new", icon: FileUp },
      { label: "Purchase Return", path: "/app/purchases/returns/new", icon: RotateCcw },
      { label: "Debit Note", path: "/app/purchases/debit-notes/new", icon: FileText },
      { label: "Purchase Orders", path: "/app/purchases/orders/new", icon: ClipboardCheck },
      { label: "Create Expense", path: "/app/expenses/new", icon: FilePlus },
    ],
  },
];

export const SETTINGS_ENTRY: NavItem = { label: "Settings", path: SETTINGS_HOME, icon: Settings };

export const SETTINGS_NAV: NavItem[] = [
  { label: "Account", path: "/app/settings/account", icon: User },
  { label: "Manage Business", path: SETTINGS_HOME, icon: Briefcase },
  { label: "Invoice Settings", path: "/app/settings/invoice", icon: FileCog },
  { label: "Print Settings", path: "/app/settings/print-settings", icon: Printer },
  { label: "Manage Users", path: "/app/settings/users", icon: UserCog },
  { label: "Reminders", path: "/app/settings/reminders", icon: BellRing },
  { label: "CA Reports Sharing", path: "/app/settings/ca-reports-sharing", icon: FileSpreadsheet },
  { label: "Pricing", path: "/app/settings/pricing", icon: BadgeIndianRupee },
  { label: "Refer & Earn", path: "/app/settings/refer-earn", icon: Gift },
  { label: "Help And Support", path: "/app/settings/help-support", icon: HelpCircle },
];
