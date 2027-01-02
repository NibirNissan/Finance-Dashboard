import { useEffect, useLayoutEffect, useRef } from "react";
import type { ComponentType, ReactNode } from "react";
import {
  ClerkProvider,
  SignIn,
  SignUp,
  useAuth,
  useClerk,
} from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { shadcn } from "@clerk/themes";
import {
  Switch,
  Route,
  useLocation,
  Router as WouterRouter,
} from "wouter";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/components/app-shell";
import { InstallBanner } from "@/components/install-app";
import { paidPage } from "@/components/upgrade-card";
import NotFound from "@/pages/not-found";
import Dashboard from "@/pages/dashboard";
import Landing from "@/pages/landing";
import Expenses from "@/pages/expenses";
import Income from "@/pages/income";
import IncomeClients from "@/pages/income-clients";
import IncomePayments from "@/pages/income-payments";
import Family from "@/pages/family";
import Join from "@/pages/join";
import Insights from "@/pages/insights";
import Recurring from "@/pages/recurring";
import Profile from "@/pages/profile";
import Pricing from "@/pages/pricing";
import Admin from "@/pages/admin";
import Onboarding from "@/pages/onboarding";
import { useLocalUser } from "@/hooks/use-local-user";
import { useSite } from "@/hooks/use-site";
import { ThemeProvider } from "@/hooks/use-theme";
import { invitePath, keptInvite } from "@/lib/family-invite";
import { MODE_HOME, rememberedMode } from "@/lib/ledger-mode";
import { appCss } from "@/lib/site";

// ── Clerk config (copy verbatim — resolved at runtime from hostname) ──────────
const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

if (!clerkPubKey) {
  throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY");
}

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/icons/icon-192.png`,
    // Hides the "Development mode" label only. The app still uses Clerk test keys
    // until a production instance is set up, which needs a domain we own.
    unsafe_disableDevelopmentModeWarnings: true,
  },
  variables: {
    colorPrimary: "#1C1917",
    colorForeground: "#1C1917",
    colorMutedForeground: "#78716c",
    colorDanger: "#EF4444",
    colorBackground: "#ffffff",
    colorInput: "#F5F0E8",
    colorInputForeground: "#1C1917",
    colorNeutral: "#E7E5E4",
    fontFamily: "'DM Sans', sans-serif",
    borderRadius: "0.75rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox:
      "bg-white rounded-2xl w-[440px] max-w-full overflow-hidden shadow-xl border border-stone-100",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "text-stone-900 font-semibold",
    headerSubtitle: "text-stone-500",
    socialButtonsBlockButtonText: "text-stone-900 font-medium",
    formFieldLabel: "text-stone-700 font-medium text-xs uppercase tracking-wide",
    footerActionLink: "text-stone-900 font-semibold",
    footerActionText: "text-stone-500",
    dividerText: "text-stone-400 text-xs",
    identityPreviewEditButton: "text-stone-600",
    formFieldSuccessText: "text-emerald-600",
    alertText: "text-stone-800",
    logoBox: "flex justify-center pb-1",
    logoImage: "h-14 w-auto",
    socialButtonsBlockButton:
      "border border-stone-200 hover:bg-stone-50 transition-colors rounded-xl",
    formButtonPrimary:
      "bg-stone-900 hover:bg-stone-800 text-white font-semibold rounded-xl",
    formFieldInput:
      "bg-[#F5F0E8] border-stone-200 text-stone-900 rounded-xl focus:border-stone-400",
    footerAction: "bg-stone-50 border-t border-stone-100",
    dividerLine: "bg-stone-200",
    alert: "bg-amber-50 border border-amber-200 rounded-xl",
    otpCodeFieldInput:
      "bg-[#F5F0E8] border-stone-200 text-stone-900 rounded-xl",
    formFieldRow: "",
    main: "",
  },
};

const queryClient = new QueryClient();

// ── Sign-in / sign-up page wrappers ──────────────────────────────────────────
function SignInPage() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--site-page,#F5F0E8)] px-4">
      <SignIn
        routing="path"
        path={`${basePath}/sign-in`}
        signUpUrl={`${basePath}/sign-up`}
      />
    </div>
  );
}

function SignUpPage() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--site-page,#F5F0E8)] px-4">
      <SignUp
        routing="path"
        path={`${basePath}/sign-up`}
        signInUrl={`${basePath}/sign-in`}
      />
    </div>
  );
}

/** Applies the name and colors chosen in the admin panel. */
function SiteLook() {
  const site = useSite();
  useEffect(() => {
    document.title = site.brandName;
  }, [site.brandName]);
  const css = appCss(site);
  return css ? <style>{css}</style> : null;
}

// ── Cache invalidation on user change ────────────────────────────────────────
function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (
        prevUserIdRef.current !== undefined &&
        prevUserIdRef.current !== userId
      ) {
        qc.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, qc]);

  return null;
}

// ── Route guards ──────────────────────────────────────────────────────────────
function HomeRedirect() {
  const { isSignedIn, isLoaded } = useAuth();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const invite = keptInvite();
    navigate(invite ? invitePath(invite) : MODE_HOME[rememberedMode()]);
  }, [isSignedIn, isLoaded, navigate]);

  if (!isLoaded) return null;
  if (isSignedIn) return null;
  return <Landing />;
}

function PrivateRoute({ children }: { children: ReactNode }) {
  const { isSignedIn, isLoaded } = useAuth();
  const { user, isLoading: userLoading, isError: profileError } = useLocalUser();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) { navigate("/"); return; }
    // Profile fetch failed — send back to home so user can re-authenticate
    if (!userLoading && profileError) { navigate("/"); return; }
    // Once user profile is fetched, gate on onboarding
    if (!userLoading && user && user.accountType === null) {
      navigate("/onboarding");
    }
  }, [isSignedIn, isLoaded, user, userLoading, profileError, navigate]);

  // Show spinner while loading; if error, navigation effect handles redirect
  if (!isLoaded || !isSignedIn || userLoading) return null;
  if (profileError || !user) return null;
  if (user.accountType === null) return null;
  return <>{children}</>;
}

function OnboardingRoute() {
  const { isSignedIn, isLoaded } = useAuth();
  const { user, isLoading: userLoading } = useLocalUser();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) { navigate("/sign-in"); return; }
    // Came from a family's invite, and joining answers this page's question
    const invite = keptInvite();
    if (invite) { navigate(invitePath(invite)); return; }
    // Already onboarded — send to dashboard
    if (!userLoading && user && user.accountType !== null) {
      navigate("/dashboard");
    }
  }, [isSignedIn, isLoaded, user, userLoading, navigate]);

  if (!isLoaded || !isSignedIn || userLoading) return null;
  if (user && user.accountType !== null) return null;
  return <Onboarding />;
}

function AdminRoute({ component: Component }: { component: ComponentType }) {
  const { isSignedIn, isLoaded } = useAuth();
  const { user } = useLocalUser();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) { navigate("/"); return; }
    if (user && user.role !== "admin") navigate("/dashboard");
  }, [isSignedIn, isLoaded, user, navigate]);

  if (!isLoaded || !isSignedIn || !user || user.role !== "admin") return null;
  return <Component />;
}

// ── Router ────────────────────────────────────────────────────────────────────
/** Pages that open inside the app shell. */
const SHELL_PAGES: Record<string, ComponentType> = {
  "/dashboard": Dashboard,
  "/expenses": Expenses,
  "/insights": Insights,
  "/recurring": Recurring,
  "/income": paidPage("income", Income),
  "/income/payments": paidPage("income", IncomePayments),
  "/income/clients": paidPage("income", IncomeClients),
  "/family": Family,
  "/profile": Profile,
  "/pricing": () => <Pricing inShell />,
};

/**
 * The browser keeps the old scroll position when only the route changes, so a
 * new page would open partway down. Runs before paint, so nothing jumps.
 */
function useScrollToTop(path: string) {
  // Braces matter: newer browsers return a promise here, which React would
  // mistake for a cleanup function.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [path]);
}

function Router() {
  const [location] = useLocation();
  const { user, isLoading } = useLocalUser();
  const path = location.toLowerCase().replace(/(.)\/+$/, "$1");
  useScrollToTop(path);

  // Pricing is public too: visitors get it as a page of its own, without the shell
  if (path === "/pricing" && isLoading) return null;
  const isPublicPricing = path === "/pricing" && !user?.accountType;
  const Page = isPublicPricing ? undefined : SHELL_PAGES[path];

  if (Page) {
    return (
      <ThemeProvider>
        <PrivateRoute>
          <AppShell path={path}>
            <Page />
          </AppShell>
        </PrivateRoute>
      </ThemeProvider>
    );
  }

  return (
    <Switch>
      <Route path="/" component={HomeRedirect} />
      <Route path="/pricing">{() => <Pricing />}</Route>
      {/* REQUIRED: /*? optional wildcard handles Clerk's OAuth sub-paths */}
      <Route path="/sign-in/*?" component={SignInPage} />
      <Route path="/sign-up/*?" component={SignUpPage} />
      <Route path="/join/:code">
        {({ code }) => <ThemeProvider><Join code={code} /></ThemeProvider>}
      </Route>
      <Route path="/onboarding" component={OnboardingRoute} />
      <Route path="/admin">
        {() => <AdminRoute component={Admin} />}
      </Route>
      <Route component={NotFound} />
    </Switch>
  );
}

// ── ClerkProvider must be inside WouterRouter to use useLocation ──────────────
function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();

  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <ClerkQueryClientCacheInvalidator />
        <TooltipProvider>
          <SiteLook />
          <InstallBanner />
          <Router />
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

export default function App() {
  return (
    <WouterRouter base={basePath}>
      <ClerkProviderWithRoutes />
    </WouterRouter>
  );
}
