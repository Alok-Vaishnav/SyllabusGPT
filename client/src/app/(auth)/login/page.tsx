import LoginForm from "@/components/auth/LoginForm";

export const instant = false;

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const redirectTo = Array.isArray(params.redirect_url) ? params.redirect_url[0] : params.redirect_url;
  return <LoginForm initialMode={params.mode === "register" ? "register" : "login"} redirectTo={redirectTo} />;
}
