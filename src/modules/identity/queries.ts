"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/shared/http/client";
import type { ProfileDTO } from "./service";

/** Mọi form của Cài đặt dùng chung khóa này, vì chúng sửa cùng một hồ sơ và cùng một số phiên bản. */
export const ME = ["me"];
export const useMe = (initial?: ProfileDTO) => useQuery({ queryKey: ME, queryFn: () => api<ProfileDTO>("GET", "/me"), initialData: initial });
