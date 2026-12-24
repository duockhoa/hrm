"use client";

import ApplicationAccessGuard from "@/components/application-access-guard/application-access-guard";
import Header from "@/components/header/header";
import Sidebar from "@/components/sidebar/sidebar";
import useMobile from "@/hooks/use-mobile";
import { useSidebarStore } from "@/store/sidebar-store";
import {
  Boxes,
  FileCheck,
  FilePenLine,
  Info,
  Package,
  PackageMinus,
  PackagePlus,
  PackageSearch,
  Send,
  Thermometer,
  Unplug,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

const menuItems = [
  {
    id: "1",
    name: "Kiểm hàng nhập kho",
    icon: <Boxes className="size-5 shrink-0" />,
    url: "/home",
  },
  {
    id: "sampling-request-drafts",
    name: "Danh sách chờ gửi PYCLM",
    icon: <FilePenLine className="size-5 shrink-0" />,
    url: "/sampling-request-drafts",
  },
  {
    id: "sampling-requests",
    name: "PYCLM đã gửi",
    icon: <Send className="size-5 shrink-0" />,
    url: "/sampling-requests",
  },
  {
    id: "warehouse-temperature-humidity-checks",
    name: "Kiểm tra nhiệt độ, độ ẩm kho",
    icon: <Thermometer className="size-5 shrink-0" />,
    url: "/warehouse-temperature-humidity-checks",
  },
  {
    id: "finished-product-summaries",
    name: "Danh sách tổng kết thành phẩm",
    icon: <PackageSearch className="size-5 shrink-0" />,
    url: "/finished-product-summaries",
  },
  {
    id: "verification-records",
    name: "Biên bản xác minh",
    icon: <FileCheck className="size-5 shrink-0" />,
    url: "/verification-records",
  },
  {
    id: "items",
    name: "Danh sách nguyên liệu",
    icon: <Package className="size-5 shrink-0" />,
    url: "/items",
  },
  {
    id: "purchase-goods-receipts",
    name: "Cảnh báo nhập kho nháp cần lên nhập kho",
    icon: <PackagePlus className="size-5 shrink-0" />,
    url: "/purchase-goods-receipts",
  },
  {
    id: "warehouse-dispatches",
    name: "Phiếu xuất kho sản xuất",
    icon: <PackageMinus className="size-5 shrink-0" />,
    url: "/warehouse-dispatches",
  },
  {
    id: "connection-history",
    name: "Lịch sử kết nối",
    icon: <Unplug className="size-5 shrink-0" />,
    url: "/connection-history",
  },
  {
    id: "about",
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
  const isReceiptPage = pathname === "/home" || pathname.startsWith("/home/");
  const hasInternalScroll = isReceiptPage || pathname === "/connection-history";
  const { isOpen, toggleSidebar } = useSidebarStore();
  const isMobile = useMobile();
  useEffect(() => {
    if (isMobile) {
      toggleSidebar();
    }
  }, [isMobile, toggleSidebar]);

  return (
    <ApplicationAccessGuard>
      <div
        className={`flex h-dvh flex-col overflow-hidden ${isReceiptPage ? "fixed inset-0" : ""}`}
      >
        <Header menu={menuItems} />
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <Sidebar isOpen={isOpen} data={menuItems} isMobile={isMobile} />
          <div
            className={`min-h-0 min-w-0 flex-1 bg-blue-50 p-2 ${hasInternalScroll ? "overflow-hidden" : "overflow-auto"}`}
          >
            {children}
          </div>
        </div>
      </div>
    </ApplicationAccessGuard>
  );
}
