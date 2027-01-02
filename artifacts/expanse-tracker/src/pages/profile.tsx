import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useLocalUser } from "@/hooks/use-local-user";
import { useToast } from "@/hooks/use-toast";
import { InstallCard } from "@/components/install-app";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChevronRight, LogOut, Save, Shield, User, UsersRound } from "lucide-react";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");

export default function Profile() {
  const { user, logout, updateUser } = useLocalUser();
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const [name, setName] = useState(user?.name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [saving, setSaving] = useState(false);

  if (!user) return null;

  const initials = user.name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`${BASE_URL}/api/user/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || undefined,
          phone: phone.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Update failed");
      updateUser(data);
      toast({ title: "Profile updated", description: "Your changes have been saved." });
    } catch (err: unknown) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Could not save changes",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  return (
    <>
      <PageHeader eyebrow="Your account" title="Profile" showAdd={false} />
      <div className="max-w-lg mx-auto px-4 sm:px-5 py-8 md:py-12 space-y-8">
        {/* Avatar */}
        <div className="flex items-center gap-5">
          <div className="w-16 h-16 rounded-2xl bg-primary flex items-center justify-center text-primary-foreground text-xl font-bold">
            {initials}
          </div>
          <div>
            <h2 className="text-xl font-semibold text-foreground">{user.name}</h2>
            <p className="text-sm text-muted-foreground">{user.email}</p>
            <div className="flex items-center gap-2 mt-1">
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize ${
                  !user.planActive
                    ? "bg-muted text-muted-foreground"
                    : "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400"
                }`}
              >
                {user.subscriptionPlan === "free" ? "Free" : user.planActive ? user.subscriptionPlan : `${user.subscriptionPlan}, ended`}
              </span>
              <Link href="/pricing" className="text-xs font-semibold text-muted-foreground underline underline-offset-2 transition hover:text-foreground">
                See plans
              </Link>
              {user.role === "admin" && (
                <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-400">
                  Admin
                </span>
              )}
            </div>
          </div>
        </div>

        {/* The phone tab bar has no room for the admin panel */}
        {user.role === "admin" && (
          <Link href="/admin" data-testid="link-admin" className="flex h-12 items-center justify-center gap-2 rounded-xl border bg-card text-sm font-semibold shadow-sm transition hover:bg-muted">
            <Shield className="w-4 h-4" /> Open admin panel
          </Link>
        )}

        {/* Edit form */}
        <form onSubmit={handleSave} className="bg-card rounded-2xl border border-border shadow-sm p-6 space-y-5">
          <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide flex items-center gap-2">
            <User className="w-4 h-4" /> Personal details
          </h2>

          <div className="space-y-1.5">
            <Label htmlFor="name" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Full name
            </Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="border-border focus:border-ring bg-background"
              placeholder="Your name"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Email
            </Label>
            <Input
              id="email"
              value={user.email}
              disabled
              className="border-border bg-muted text-muted-foreground cursor-not-allowed"
            />
            <p className="text-xs text-muted-foreground">Email is managed by your sign-in provider.</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="phone" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Phone (optional)
            </Label>
            <Input
              id="phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="border-border focus:border-ring bg-background"
              placeholder="+880 1XXX XXX XXX"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Account type
            </Label>
            <div className="text-sm text-foreground bg-muted border border-border rounded-xl px-3 py-2">
              {user.accountType}
            </div>
          </div>

          <Button
            type="submit"
            disabled={saving}
            className="w-full bg-primary hover:opacity-90 text-primary-foreground rounded-xl"
          >
            <Save className="w-4 h-4 mr-2" />
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </form>

        <Link href="/family" data-testid="link-family" className="flex items-center gap-4 rounded-2xl border border-border bg-card p-6 shadow-sm transition hover:bg-muted/50">
          <UsersRound className="size-5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Family</span>
            <span className="block text-sm text-muted-foreground">Share one book of expenses with the people at home</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </Link>

        <InstallCard />

        {/* Danger zone */}
        <div className="bg-card rounded-2xl border border-border shadow-sm p-6">
          <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide mb-4">
            Account
          </h2>
          <Button
            variant="outline"
            onClick={handleLogout}
            className="w-full border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 rounded-xl dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <LogOut className="w-4 h-4 mr-2" />
            Sign out
          </Button>
        </div>
      </div>
    </>
  );
}
