import { redirect } from "next/navigation";

/** No dashboard for technicians: the home page is the jobs board. */
export default function Home() {
  redirect("/jobs");
}
