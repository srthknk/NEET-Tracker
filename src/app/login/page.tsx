import { LoginForm } from "@/components/login-form";

export default function LoginPage() {
  return <LoginForm displayName={process.env.APP_DISPLAY_NAME ?? "Sarthak"} />;
}
