import { useAuth, useClerk } from "@clerk/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { IncomeKind } from "@workspace/api-client-react";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");

export type PaidFeature = "income" | "family";

export interface LocalUser {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  accountType: "Single Person" | "Family" | null;
  /** How they earn. Empty until they have chosen in income mode. */
  incomeKinds: IncomeKind[];
  role: "user" | "admin";
  subscriptionPlan: string;
  subscriptionExpiry: string | null;
  /** False once a paid plan has run out. */
  planActive: boolean;
  /** Which paid features are open to this person. */
  features: Record<PaidFeature, boolean>;
  status: "active" | "suspended";
}

export function useLocalUser() {
  const { isSignedIn, isLoaded } = useAuth();
  const { signOut } = useClerk();
  const queryClient = useQueryClient();
  const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

  const {
    data: user = null,
    isPending: isProfilePending,
    isError: isProfileError,
  } = useQuery<LocalUser>({
    queryKey: ["local-user-profile"],
    queryFn: async () => {
      const res = await fetch(`${BASE_URL}/api/user/profile`);
      if (!res.ok) throw new Error(`Profile fetch failed: ${res.status}`);
      return res.json();
    },
    enabled: !!isSignedIn && isLoaded,
    staleTime: 60_000,
    retry: 1,
  });

  const logout = () =>
    signOut({ redirectUrl: `${window.location.origin}${basePath || "/"}` });

  const updateUser = (updated: LocalUser) => {
    queryClient.setQueryData(["local-user-profile"], updated);
  };

  // isLoading: true until BOTH Clerk and the profile query have resolved
  const isLoading = !isLoaded || (!!isSignedIn && isProfilePending);

  return {
    user,
    isAuthenticated: !!isSignedIn && isLoaded,
    isLoading,
    isError: isProfileError,
    logout,
    updateUser,
  };
}
