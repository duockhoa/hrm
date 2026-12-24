"use client";

import ApplicationAccessGuard from "@/components/application-access-guard/application-access-guard";
import Header from "@/components/header/header";
import Sidebar from "@/components/sidebar/sidebar";
import useMobile from "@/hooks/use-mobile";
import { API_ROUTES } from "@/lib/api-routes";
import { useSidebarStore } from "@/store/sidebar-store";
import { userService } from "@/services/index.service";
import {
  Boxes,
  CalendarCheck,
  ChartColumn,
  ClipboardList,
  ClipboardCheck,
  ClipboardPenLine,
  FlaskConical,
  Gauge,
  Info,
  Layers3,
  ListChecks,
  ListTree,
  PackageCheck,
  PackageSearch,
  Scale,
  Send,
  TriangleAlert,
  Wrench,
  Unplug,
} from "lucide-react";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import useSWR from "swr";

const data = [
  {
    id: "1",
    name: "Lô bán thành phẩm",
    icon: <Boxes className="size-5 shrink-0" />,
    url: "/home",
  },
  {
    id: "2",
    name: "Lô thành phẩm",
    icon: <PackageCheck className="size-5 shrink-0" />,
    url: "/finished-product-production-orders",
  },
  {
    id: "3",
    name: "Danh mục thành phẩm",
    icon: <ClipboardList className="size-5 shrink-0" />,
    url: "/finished-products",
  },
  {
    id: "4",
    name: "Danh mục bán thành phẩm",
    icon: <Layers3 className="size-5 shrink-0" />,
    url: "/semi-finished-products",
  },
  {
    id: "5",
    name: "Danh mục nguyên liệu",
    icon: <FlaskConical className="size-5 shrink-0" />,
    url: "/raw-materials",
  },
  {
    id: "7",
    name: "Kiểm tra chênh áp",
    icon: <Gauge className="size-5 shrink-0" />,
    url: "/pressure-differentials",
  },
  {
    id: "8",
    name: "Checklist vệ sinh xưởng",
    icon: <ClipboardCheck className="size-5 shrink-0" />,
    url: "/cleaning-checklists",
  },
  {
    id: "maintenance-requests",
    name: "Báo cáo sự cố",
    icon: <Wrench className="size-5 shrink-0" />,
    url: "/maintenance-requests",
  },
  {
    id: "6",
    name: "Tổng hợp lô sản xuất",
    icon: <ListChecks className="size-5 shrink-0" />,
    url: "/product-orders",
  },
  {
    id: "finished-product-summaries",
    name: "Danh sách tổng kết thành phẩm",
    icon: <PackageSearch className="size-5 shrink-0" />,
    url: "/finished-product-summaries",
  },
  {
    id: "9",
    name: "Sai lệch",
    icon: <TriangleAlert className="size-5 shrink-0" />,
    url: "/production-order-deviations",
  },
  {
    id: "production-order-date-checks",
    name: "Phiếu theo dõi In Date",
    icon: <CalendarCheck className="size-5 shrink-0" />,
    url: "/production-order-date-checks",
  },
  {
    id: "filter-usage-records",
    name: "Sổ theo dõi sử dụng cột lọc",
    icon: <ListTree className="size-5 shrink-0" />,
    url: "/filter-usage-records",
  },
  {
    id: "pending-mixing-records",
    name: "Phiếu pha chế cần duyệt",
    icon: <ClipboardPenLine className="size-5 shrink-0" />,
    url: "/pending-mixing-records",
    permission: "production-orders.read",
  },
  {
    id: "pending-weighing-records",
    name: "Phiếu cân cần duyệt",
    icon: <Scale className="size-5 shrink-0" />,
    url: "/pending-weighing-records",
    permission: "production-orders.read",
  },
  {
    id: "sampling-requests",
    name: "PYCLM đã gửi",
    icon: <Send className="size-5 shrink-0" />,
    url: "/sampling-requests",
    permission: "production-orders.read",
  },
  {
    id: "10",
    name: "Báo cáo",
    icon: <ChartColumn className="size-5 shrink-0" />,
    url: "/reports",
  },
  {
    id: "connection-history",
    name: "Lịch sử kết nối",
    icon: <Unplug className="size-5 shrink-0" />,
    url: "/connection-history",
    permission: "users.list",
  },
  {
    id: "11",
    name: "About",
    icon: <Info className="size-5 shrink-0" />,
    url: "/about",
  },
];

export default function MainLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const pathname = usePathname();
  const isReportsPage =
    pathname === "/reports" || pathname.startsWith("/reports/");
  const isConnectionHistoryPage = pathname === "/connection-history";
  const isLotPage = ["/home", "/finished-product-production-orders"].some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
  const hasInternalScroll = isReportsPage || isConnectionHistoryPage || isLotPage;
  const { isOpen, toggleSidebar } = useSidebarStore();
  const isMobile = useMobile();
  useEffect(() => {
    if (isMobile) {
      toggleSidebar();
    }
  }, [isMobile, toggleSidebar]);

  const { data: myPermissions } = useSWR(
    API_ROUTES.users.myPermissions,
    userService.fetchMyPermissions,
  );
  const menuData = data.filter(
    ({ permission }) =>
      !permission || myPermissions?.permissionKeys.includes(permission),
  );

  return (
    <ApplicationAccessGuard>
      <div className="flex h-dvh flex-col overflow-hidden">
        <Header menu={menuData} />
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <Sidebar isOpen={isOpen} data={menuData} isMobile={isMobile} />
          <div
            className={`relative min-h-0 min-w-0 flex-1 bg-blue-50 p-2 ${hasInternalScroll ? "overflow-hidden" : "overflow-auto"}`}
          >
            {children}
          </div>
        </div>
      </div>
    </ApplicationAccessGuard>
  );
}
