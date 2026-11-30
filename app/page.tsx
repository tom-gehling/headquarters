import { redirect } from "next/navigation";

// Nothing public at the root yet; a homepage can replace this later.
export default function Home() {
  redirect("/dashboard");
}
