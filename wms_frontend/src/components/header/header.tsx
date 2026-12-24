"use client";
import GlobalSearch, { type SearchMenu } from "@/components/global-search";
import Image from "next/image";
import UserCard from "../user-card/user-card";
import Notification from "../notification/notification";
import Search from "../search/search";
import useSWR from "swr";
import { useSidebarStore } from "@/store/sidebar-store";
import { MdDehaze } from "react-icons/md";
import useUserStore from "@/store/user.store";
import { API_ROUTES } from "@/lib/api-routes";
import { userService } from "@/services/index.service";
import { useEffect } from "react";

export default function Header({ menu }: { menu?: SearchMenu }) {
  const { toggleSidebar } = useSidebarStore();
  const { setUser } = useUserStore();
  const { data: user } = useSWR(API_ROUTES.users.me, userService.fetcherMe);
  useEffect(() => {
    if (user) {
      setUser(user);
    }
  }, [setUser, user]);

  return (
    <header className="flex items-center justify-between p-2 bg-white px-4 border-b border-gray-200 h-[60px]">
      <div className="flex min-w-0 items-center gap-2">
        <button
          onClick={toggleSidebar}
          className="p-2 rounded-full hover:bg-gray-100"
        >
          <MdDehaze size={22} />
        </button>
        <Image
          src={"/dkpharmalogo.png"}
          alt="Logo"
          width={140}
          height={60}
          className="min-w-0 object-contain p-1 sm:p-4"
        />
        <h1 className="text-xl hidden md:block">KHO DƯỢC KHOA</h1>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-3">
        <div className={menu ? "relative [&_input]:pl-9" : undefined}>
          {menu && (
            <GlobalSearch menu={menu} app="wms" userId={Number(user?.id) || 0} />
          )}
          <Search />
        </div>
        <Notification userId={Number(user?.id) || undefined} />

        <UserCard user={user} />
      </div>
    </header>
  );
}
