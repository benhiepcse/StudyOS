"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api } from "@/shared/http/client";
import type { ActivityDTO, DeletedHubDTO, HubDTO, InviteDTO, MemberDTO, VoteDTO, VoteOptionDTO } from "./domain";

/** Đánh dấu cũ khóa này là mọi dữ liệu của mọi Hub được tải lại. */
export const HUBS = ["hubs"];
export const hubKey = (id: string) => [...HUBS, "one", id];

export const useHubs = () =>
  useQuery({ queryKey: [...HUBS, "list"], queryFn: () => api<{ items: HubDTO[]; deleted: DeletedHubDTO[] }>("GET", "/hubs") });

export const useHub = (id: string) => useQuery({ queryKey: hubKey(id), queryFn: () => api<HubDTO>("GET", `/hubs/${id}`) });

export const useMembers = (id: string) =>
  useQuery({ queryKey: [...hubKey(id), "members"], queryFn: () => api<MemberDTO[]>("GET", `/hubs/${id}/members`) });

export const useInvites = (id: string) =>
  useQuery({ queryKey: [...hubKey(id), "invites"], queryFn: () => api<InviteDTO[]>("GET", `/hubs/${id}/invites`) });

/** Dùng được cả với Hub đã bị xóa bằng biểu quyết: khi đó chỉ có biểu quyết khôi phục. */
export const useVotes = (id: string) =>
  useQuery({
    queryKey: [...hubKey(id), "votes"],
    queryFn: () => api<{ items: VoteDTO[]; options: VoteOptionDTO[] }>("GET", `/hubs/${id}/votes`),
  });

export const useActivity = (id: string) =>
  useInfiniteQuery({
    queryKey: [...hubKey(id), "activity"],
    queryFn: ({ pageParam }) =>
      api<{ items: ActivityDTO[]; nextCursor: number | null }>("GET", `/hubs/${id}/activity${pageParam ? `?cursor=${pageParam}` : ""}`),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextCursor,
  });
